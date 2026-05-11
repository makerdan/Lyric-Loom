/**
 * Zod-backed request validation middleware factories.
 *
 * Each factory returns an Express middleware that runs a Zod schema against
 * the relevant part of the request and either:
 *   - replaces the request property with the parsed (and possibly transformed/
 *     defaulted) data on success, then calls `next()`.
 *   - responds 400 with the first validation error message on failure.
 *
 * By replacing `req.body` / `req.query` / `req.params` with the Zod output,
 * route handlers receive fully-typed, coerced values and can skip redundant
 * `.trim()`, `.parseInt()`, or default-value logic.
 *
 * Usage:
 *   router.post("/path", validateBody(MySchema), handler);
 *   router.get("/path/:id", validateParams(ParamsSchema), handler);
 */

import { type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { logger } from "../lib/logger";

type AnyZodSchema = z.ZodTypeAny;

/**
 * Validates `req.body` against `schema`. On success, replaces `req.body`
 * with the Zod-parsed output (transforms and defaults applied). On failure,
 * responds 400 with the first issue message and logs all issues at WARN.
 */
export function validateBody<T extends AnyZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {}) as z.SafeParseReturnType<
      z.input<T>,
      z.output<T>
    >;
    if (!result.success) {
      const firstMessage = result.error.issues[0]?.message ?? result.error.message;
      logger.warn(
        { method: req.method, url: req.url, issues: result.error.issues },
        "request body validation failed",
      );
      res.status(400).json({
        error: firstMessage,
      });
      return;
    }
    req.body = result.data;
    next();
  };
}

/**
 * Validates `req.query` against `schema`. On success, merges the parsed
 * output back into `req.query` (express re-parses the query string, so we
 * use Object.assign rather than replacing the reference). On failure, responds
 * 400 with the full Zod error message.
 */
export function validateQuery<T extends AnyZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query) as z.SafeParseReturnType<z.input<T>, z.output<T>>;
    if (!result.success) {
      logger.warn(
        { method: req.method, url: req.url, issues: result.error.issues },
        "request query validation failed",
      );
      res.status(400).json({
        error: result.error.message,
      });
      return;
    }
    Object.assign(req.query, result.data);
    next();
  };
}

/**
 * Validates `req.params` against `schema`. On success, replaces `req.params`
 * with the parsed output so numeric IDs (validated with z.coerce.number())
 * arrive as numbers rather than strings. On failure, responds 400.
 */
export function validateParams<T extends AnyZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params) as z.SafeParseReturnType<z.input<T>, z.output<T>>;
    if (!result.success) {
      logger.warn(
        { method: req.method, url: req.url, issues: result.error.issues },
        "request params validation failed",
      );
      res.status(400).json({
        error: result.error.message,
      });
      return;
    }
    (req as Request & { params: unknown }).params = result.data;
    next();
  };
}

/** Configuration for `validateFile` — what the route will accept. */
export type FileValidationOpts = {
  allowedExtensions: string[];
  allowedMimeTypes: string[];
  maxBytes: number;
};

/**
 * Builds a Zod schema for a `multer`-uploaded file object.
 *
 * MIME type matching uses `.includes()` rather than strict equality to
 * accommodate vendor subtypes (e.g. "image/jpeg" matches "jpeg") and to
 * accept `application/octet-stream`, which browsers and some HTTP clients
 * send when they cannot determine the real type.
 */
function buildFileSchema(opts: FileValidationOpts) {
  return z.object({
    originalname: z
      .string()
      .refine(
        (name) => opts.allowedExtensions.some((ext) => name.toLowerCase().endsWith(ext)),
        `File must have one of these extensions: ${opts.allowedExtensions.join(", ")}`,
      ),
    mimetype: z
      .string()
      .refine(
        (mime) =>
          opts.allowedMimeTypes.some((allowed) => mime.toLowerCase().includes(allowed)) ||
          mime === "application/octet-stream",
        `File MIME type is not allowed`,
      ),
    size: z
      .number()
      .max(
        opts.maxBytes,
        `File exceeds maximum size of ${Math.round(opts.maxBytes / 1024 / 1024)} MB`,
      ),
  });
}

/**
 * Validates a file uploaded via `multer` (available as `req.file`).
 *
 * Checks extension, MIME type, and size against `opts`. Responds 400 if
 * no file was uploaded or if any check fails. Must be placed after the
 * `multer` middleware that populates `req.file`.
 */
export function validateFile(opts: FileValidationOpts) {
  const schema = buildFileSchema(opts);

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }

    const result = schema.safeParse({
      originalname: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
    });

    if (!result.success) {
      res.status(400).json({ error: result.error.issues[0]?.message ?? "Invalid file" });
      return;
    }

    next();
  };
}
