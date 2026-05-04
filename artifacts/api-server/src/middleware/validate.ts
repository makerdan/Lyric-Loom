import { type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { logger } from "../lib/logger";

type AnyZodSchema = z.ZodTypeAny;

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

export type FileValidationOpts = {
  allowedExtensions: string[];
  allowedMimeTypes: string[];
  maxBytes: number;
};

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
