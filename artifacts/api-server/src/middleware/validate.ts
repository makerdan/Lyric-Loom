import { type Request, type Response, type NextFunction } from "express";
import { z } from "zod";

type AnyZodSchema = z.ZodTypeAny;

export function validateBody<T extends AnyZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body) as z.SafeParseReturnType<z.input<T>, z.output<T>>;
    if (!result.success) {
      res.status(400).json({
        error: result.error.message,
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
      res.status(400).json({
        error: result.error.message,
      });
      return;
    }
    (req as Request & { query: unknown }).query = result.data;
    next();
  };
}

export function validateParams<T extends AnyZodSchema>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params) as z.SafeParseReturnType<z.input<T>, z.output<T>>;
    if (!result.success) {
      res.status(400).json({
        error: result.error.message,
      });
      return;
    }
    (req as Request & { params: unknown }).params = result.data;
    next();
  };
}

export function validateFile(opts: { allowedExtensions: string[]; maxBytes: number }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.file) {
      res.status(400).json({ error: "No file uploaded" });
      return;
    }
    const name = req.file.originalname;
    const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
    if (!opts.allowedExtensions.includes(ext)) {
      res.status(400).json({
        error: `Only ${opts.allowedExtensions.join(", ")} files are allowed`,
      });
      return;
    }
    if (req.file.size > opts.maxBytes) {
      res.status(400).json({
        error: `File exceeds maximum size of ${Math.round(opts.maxBytes / 1024 / 1024)} MB`,
      });
      return;
    }
    next();
  };
}
