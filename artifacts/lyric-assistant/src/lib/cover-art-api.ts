/**
 * Thin client for the Cover Art Studio API.
 * We hand-roll this rather than going through OpenAPI codegen to keep the
 * spec lean — these routes are app-internal and don't need cross-platform
 * type generation.
 */

export type CoverArtTier = "free" | "creator" | "pro";

export interface CoverArtModel {
  id: string;
  displayName: string;
  provider: string;
  capabilities: string[];
  nativeAspectRatios: string[];
  costCredits: number;
  minPlanTier: CoverArtTier;
  allowed: boolean;
  description: string;
}

export interface CoverArtAsset {
  id: number;
  storageKey: string;
  url: string;
  thumbUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sourceType: "upload" | "generated" | "edited";
  parentAssetId: number | null;
  modelId: string | null;
  prompt: string | null;
  createdAt: string;
}

export interface AssetListResponse {
  items: CoverArtAsset[];
  nextCursor: number | null;
}

export interface CoverArtFolder {
  id: number;
  name: string;
  createdAt: string;
  count: number;
}

const API = "/api";

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    credentials: "include",
  });
  if (!resp.ok) {
    let body: unknown = null;
    try {
      body = await resp.json();
    } catch {}
    const msg =
      (body as { error?: string; message?: string } | null)?.error ??
      (body as { message?: string } | null)?.message ??
      `Request failed (${resp.status})`;
    const err = new Error(msg) as Error & { status: number; body: unknown };
    err.status = resp.status;
    err.body = body;
    throw err;
  }
  if (resp.status === 204) return undefined as T;
  return (await resp.json()) as T;
}

export async function listModels(): Promise<{ models: CoverArtModel[]; tier: CoverArtTier }> {
  return jsonFetch("/cover-art/models");
}

export async function listAssets(opts?: {
  cursor?: number;
  folderId?: number;
  unfoldered?: boolean;
}): Promise<AssetListResponse> {
  const params = new URLSearchParams();
  if (opts?.cursor) params.set("cursor", String(opts.cursor));
  if (opts?.folderId) params.set("folderId", String(opts.folderId));
  if (opts?.unfoldered) params.set("unfoldered", "1");
  const qs = params.size > 0 ? `?${params.toString()}` : "";
  return jsonFetch(`/cover-art/assets${qs}`);
}

export async function deleteAsset(id: number): Promise<void> {
  await jsonFetch(`/cover-art/assets/${id}`, { method: "DELETE" });
}

export async function generateCover(opts: {
  modelId: string;
  prompt: string;
  aspectRatio: string;
}): Promise<CoverArtAsset> {
  return jsonFetch("/cover-art/generate", {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

export async function lyricToPrompt(opts: {
  songTitle?: string;
  styleKeywords?: string;
  lyrics: string;
}): Promise<{ prompt: string }> {
  return jsonFetch("/cover-art/lyric-prompt", {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

export async function uploadCover(file: File): Promise<CoverArtAsset> {
  const meta = await jsonFetch<{ uploadURL: string; objectPath: string }>(
    "/storage/uploads/request-url",
    {
      method: "POST",
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        contentType: file.type,
      }),
    },
  );
  const putResp = await fetch(meta.uploadURL, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!putResp.ok) throw new Error(`Upload failed (${putResp.status})`);
  const dims = await readImageDimensions(file).catch(() => null);
  return jsonFetch<CoverArtAsset>("/cover-art/assets", {
    method: "POST",
    body: JSON.stringify({
      uploadURL: meta.uploadURL,
      mimeType: file.type,
      width: dims?.width,
      height: dims?.height,
    }),
  });
}

function readImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const out = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("decode failed"));
    };
    img.src = url;
  });
}

export type AiEditOperation = "bg-swap" | "upscale" | "style-transfer";

export async function editCover(opts: {
  assetId: number;
  operation: AiEditOperation;
  prompt?: string;
  modelId?: string;
}): Promise<CoverArtAsset> {
  return jsonFetch("/cover-art/edit", {
    method: "POST",
    body: JSON.stringify(opts),
  });
}

/**
 * Upload the result of a client-side edit (canvas blob) as a new asset,
 * linking it to the source via parentAssetId and marking sourceType='edited'.
 */
export async function saveClientEdit(opts: {
  blob: Blob;
  parentAssetId: number;
  width?: number;
  height?: number;
}): Promise<CoverArtAsset> {
  const meta = await jsonFetch<{ uploadURL: string; objectPath: string }>(
    "/storage/uploads/request-url",
    {
      method: "POST",
      body: JSON.stringify({
        name: "edited-cover.png",
        size: opts.blob.size,
        contentType: opts.blob.type || "image/png",
      }),
    },
  );
  const putResp = await fetch(meta.uploadURL, {
    method: "PUT",
    headers: { "Content-Type": opts.blob.type || "image/png" },
    body: opts.blob,
  });
  if (!putResp.ok) throw new Error(`Upload failed (${putResp.status})`);
  return jsonFetch<CoverArtAsset>("/cover-art/assets", {
    method: "POST",
    body: JSON.stringify({
      uploadURL: meta.uploadURL,
      mimeType: opts.blob.type || "image/png",
      width: opts.width,
      height: opts.height,
      parentAssetId: opts.parentAssetId,
      sourceType: "edited",
    }),
  });
}

/**
 * Upload the result of a client-side edit as an overwrite of the existing asset
 * (replaces the stored file in-place rather than creating a new asset record).
 */
export async function overwriteClientEdit(opts: {
  blob: Blob;
  assetId: number;
  width?: number;
  height?: number;
}): Promise<CoverArtAsset> {
  const meta = await jsonFetch<{ uploadURL: string; objectPath: string }>(
    "/storage/uploads/request-url",
    {
      method: "POST",
      body: JSON.stringify({
        name: "edited-cover.png",
        size: opts.blob.size,
        contentType: opts.blob.type || "image/png",
      }),
    },
  );
  const putResp = await fetch(meta.uploadURL, {
    method: "PUT",
    headers: { "Content-Type": opts.blob.type || "image/png" },
    body: opts.blob,
  });
  if (!putResp.ok) throw new Error(`Upload failed (${putResp.status})`);
  return jsonFetch<CoverArtAsset>(`/cover-art/assets/${opts.assetId}/overwrite`, {
    method: "PATCH",
    body: JSON.stringify({
      uploadURL: meta.uploadURL,
      mimeType: opts.blob.type || "image/png",
      width: opts.width,
      height: opts.height,
    }),
  });
}

export async function getBranchCover(branchId: number): Promise<CoverArtAsset | null> {
  const r = await jsonFetch<{ asset: CoverArtAsset | null }>(
    `/cover-art/branches/${branchId}/cover`,
  );
  return r.asset;
}

export async function attachBranchCover(branchId: number, assetId: number): Promise<void> {
  await jsonFetch(`/cover-art/branches/${branchId}/cover`, {
    method: "PUT",
    body: JSON.stringify({ assetId }),
  });
}

export async function detachBranchCover(branchId: number): Promise<void> {
  await jsonFetch(`/cover-art/branches/${branchId}/cover`, { method: "DELETE" });
}

/* Folder management */

export async function listFolders(): Promise<{ folders: CoverArtFolder[] }> {
  return jsonFetch("/cover-art/folders");
}

export async function createFolder(name: string): Promise<CoverArtFolder> {
  return jsonFetch("/cover-art/folders", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function deleteFolder(id: number): Promise<void> {
  await jsonFetch(`/cover-art/folders/${id}`, { method: "DELETE" });
}

export async function assignFolder(assetId: number, folderId: number | null): Promise<void> {
  await jsonFetch(`/cover-art/assets/${assetId}/folder`, {
    method: "PUT",
    body: JSON.stringify({ folderId }),
  });
}
