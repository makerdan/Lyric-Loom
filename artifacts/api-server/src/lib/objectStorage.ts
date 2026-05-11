/**
 * Replit Object Storage service layer.
 *
 * Wraps the Google Cloud Storage client configured to authenticate through
 * Replit's local sidecar proxy (port 1106) rather than against a real GCP
 * project. The sidecar handles credential vending and bucket routing
 * transparently, so the bucket name used here is whatever Replit assigns when
 * the Object Storage tool creates the bucket.
 *
 * Two conceptual namespaces are supported, controlled by env vars:
 *
 *   PUBLIC_OBJECT_SEARCH_PATHS  — comma-separated list of
 *       `/<bucket>/<prefix>` paths that are searched in order when a request
 *       arrives for a public asset (e.g. cover art, knowledge doc icons).
 *
 *   PRIVATE_OBJECT_DIR          — a single `/<bucket>/<prefix>` path under
 *       which user-uploaded private files are stored with ACL enforcement.
 *       Upload URLs are signed by the sidecar and scoped to a random UUID so
 *       two uploads never collide.
 *
 * Path format used throughout: `/<bucketName>/<objectName>` (leading slash
 * optional; `parseObjectPath` normalises both forms).
 */

import { Storage, File } from "@google-cloud/storage";
import { Readable } from "stream";
import { randomUUID } from "crypto";
import {
  ObjectAclPolicy,
  ObjectPermission,
  canAccessObject,
  getObjectAclPolicy,
  setObjectAclPolicy,
} from "./objectAcl";

/** Replit sidecar endpoint — credentials and signed-URL generation live here. */
const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

/**
 * GCS client wired to authenticate via Replit's sidecar rather than
 * application-default credentials. The `external_account` credential type
 * tells the library to exchange a sidecar-issued access token for GCS tokens.
 */
export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

/** Thrown when a requested object does not exist in storage. */
export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export class ObjectStorageService {
  constructor() {}

  /**
   * Returns the ordered list of public search path prefixes from the env var.
   * Throws when the variable is unset — this surfaces misconfiguration at
   * request time rather than silently returning no results.
   */
  getPublicObjectSearchPaths(): Array<string> {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
    const paths = Array.from(
      new Set(
        pathsStr
          .split(",")
          .map((path) => path.trim())
          .filter((path) => path.length > 0),
      ),
    );
    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Create a bucket in 'Object Storage' " +
          "tool and set PUBLIC_OBJECT_SEARCH_PATHS env var (comma-separated paths).",
      );
    }
    return paths;
  }

  /** Returns the private upload directory from the env var. Throws if unset. */
  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var.",
      );
    }
    return dir;
  }

  /**
   * Searches each public search path in order and returns the first GCS `File`
   * whose full path (`<searchPath>/<filePath>`) exists. Returns null if the
   * file is not found in any path — the route should respond 404.
   */
  async searchPublicObject(filePath: string): Promise<File | null> {
    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullPath = `${searchPath}/${filePath}`;

      const { bucketName, objectName } = parseObjectPath(fullPath);
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(objectName);

      const [exists] = await file.exists();
      if (exists) {
        return file;
      }
    }

    return null;
  }

  /**
   * Streams `file` to the caller as a Web `Response`. Content-Type and
   * Content-Length are derived from GCS object metadata. Cache-Control is set
   * to "public" for ACL-public objects and "private" for ACL-private ones.
   *
   * The Node.js readable stream is converted to a Web ReadableStream so
   * the Response can be returned from Express route handlers that support
   * streaming (e.g. via `res.send` wrapping).
   */
  async downloadObject(file: File, cacheTtlSec: number = 3600): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const isPublic = aclPolicy?.visibility === "public";

    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    const headers: Record<string, string> = {
      "Content-Type": (metadata.contentType as string) || "application/octet-stream",
      "Cache-Control": `${isPublic ? "public" : "private"}, max-age=${cacheTtlSec}`,
    };
    if (metadata.size) {
      headers["Content-Length"] = String(metadata.size);
    }

    return new Response(webStream, { headers });
  }

  /**
   * Generates a signed PUT URL for a new private object.
   *
   * The object path is `<PRIVATE_OBJECT_DIR>/uploads/<uuid>`, scoped under the
   * private directory so it can later be resolved by `getObjectEntityFile`.
   * The signed URL is valid for 15 minutes (900 s), after which the client must
   * request a fresh one.
   */
  async getObjectEntityUploadURL(): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var.",
      );
    }

    const objectId = randomUUID();
    const fullPath = `${privateObjectDir}/uploads/${objectId}`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    return signObjectURL({
      bucketName,
      objectName,
      method: "PUT",
      ttlSec: 900,
    });
  }

  /**
   * Resolves an internal `/objects/<entityId>` path to the actual GCS `File`.
   *
   * The path format `/objects/<...>` is our internal canonical form; it maps to
   * `<PRIVATE_OBJECT_DIR>/<entityId>` in the actual bucket. Throws
   * `ObjectNotFoundError` if the path format is wrong or the object is missing.
   */
  async getObjectEntityFile(objectPath: string): Promise<File> {
    if (!objectPath.startsWith("/objects/")) {
      throw new ObjectNotFoundError();
    }

    const parts = objectPath.slice(1).split("/");
    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) {
      entityDir = `${entityDir}/`;
    }
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const objectFile = bucket.file(objectName);
    const [exists] = await objectFile.exists();
    if (!exists) {
      throw new ObjectNotFoundError();
    }
    return objectFile;
  }

  /**
   * Converts a raw GCS HTTPS URL back to our internal `/objects/<entityId>`
   * canonical form. Non-GCS paths (already in internal form or relative paths)
   * are returned unchanged.
   *
   * This is needed because some upload flows return a full GCS URL from the
   * client, while most internal APIs operate on the canonical form.
   */
  normalizeObjectEntityPath(rawPath: string): string {
    if (!rawPath.startsWith("https://storage.googleapis.com/")) {
      return rawPath;
    }

    const url = new URL(rawPath);
    const rawObjectPath = url.pathname;

    let objectEntityDir = this.getPrivateObjectDir();
    if (!objectEntityDir.endsWith("/")) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!rawObjectPath.startsWith(objectEntityDir)) {
      return rawObjectPath;
    }

    const entityId = rawObjectPath.slice(objectEntityDir.length);
    return `/objects/${entityId}`;
  }

  /**
   * Normalises `rawPath` to internal form, resolves the GCS file, and sets
   * `aclPolicy` on it. Returns the normalised path so the caller can store it.
   *
   * When `rawPath` does not start with "/" after normalisation (i.e. it is an
   * external or already-resolved URL not owned by this storage layer), the
   * function is a no-op and returns the path unchanged — this prevents errors
   * when the same code path handles both internal and external media URLs.
   */
  async trySetObjectEntityAclPolicy(rawPath: string, aclPolicy: ObjectAclPolicy): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);
    if (!normalizedPath.startsWith("/")) {
      return normalizedPath;
    }

    const objectFile = await this.getObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, aclPolicy);
    return normalizedPath;
  }

  /**
   * Convenience wrapper around `canAccessObject` that defaults the requested
   * permission to READ when none is specified. Routes use this to guard
   * download endpoints without repeating the import.
   */
  async canAccessObjectEntity({
    userId,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    objectFile: File;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }
}

/**
 * Splits a `/<bucketName>/<objectName>` path string into its two components.
 * Accepts paths with or without a leading slash.
 *
 * The bucket name is always the first path segment; everything after it
 * (including nested slashes) is the object name within that bucket.
 *
 * Throws for paths with fewer than two segments (no object name).
 */
function parseObjectPath(path: string): {
  bucketName: string;
  objectName: string;
} {
  if (!path.startsWith("/")) {
    path = `/${path}`;
  }
  const pathParts = path.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");

  return {
    bucketName,
    objectName,
  };
}

/**
 * Requests a signed URL from the Replit sidecar service.
 *
 * The sidecar issues signed GCS URLs on the server's behalf so the browser
 * can upload or download directly without routing the bytes through this
 * server. The `ttlSec` parameter controls how long the signed URL remains
 * valid; after expiry the client must request a fresh one.
 *
 * Uses a 30-second timeout so a slow sidecar does not block request handlers
 * indefinitely.
 */
async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(`${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`,
    );
  }

  const { signed_url: signedURL } = (await response.json()) as { signed_url: string };
  return signedURL;
}
