import type { Request, Response, NextFunction } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/AppError.js";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      message: err.message,
    });
  }

  if (err instanceof multer.MulterError) {
    return res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      message: err.message,
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: "Validation failed",
      errors: err.issues,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({
        message: "Email or username already exists",
      });
    }
  }

  const { code, type } = (err ?? {}) as { code?: string; type?: string };
  if (code === "P2025")
    return res.status(404).json({ message: "Record not found" });
  if (type === "entity.parse.failed" || err instanceof URIError)
    return res.status(400).json({ message: "Malformed request" });
  if (type === "entity.too.large")
    return res.status(413).json({ message: "Body too large" });
  if (
    [
      "P1001",
      "P1002",
      "P1017",
      "P2024",
      "P2028",
      "P2034",
      "ECONNREFUSED",
      "ETIMEDOUT",
      "57P01",
    ].includes(code ?? "") ||
    err instanceof Prisma.PrismaClientInitializationError
  )
    return res.status(503).json({ message: "Service unavailable" });
  console.error("Unexpected request failure", code);
  return res.status(500).json({
    message: "Internal server error",
  });
}
