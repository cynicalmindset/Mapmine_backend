import { afterEach, describe, expect, it, spyOn } from "bun:test";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "../src/generated/prisma/client.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { AppError } from "../src/utils/AppError.js";
import { requestApp } from "./helpers/http.js";

interface CapturedResponse {
  statusCode: number;
  body: unknown;
}

function createMockResponse(): { res: Response; result: CapturedResponse } {
  const result: CapturedResponse = { statusCode: 200, body: undefined };
  const res = {
    status(code: number) {
      result.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      result.body = payload;
      return this;
    },
  } as unknown as Response;

  return { res, result };
}

describe("errorHandler", () => {
  let consoleErrorSpy: ReturnType<typeof spyOn> | undefined;

  afterEach(() => {
    consoleErrorSpy?.mockRestore();
    consoleErrorSpy = undefined;
  });

  it("handles AppError with its statusCode and message", () => {
    const { res, result } = createMockResponse();
    errorHandler(
      new AppError(404, "Resource not found"),
      {} as Request,
      res,
      (() => {}) as NextFunction
    );

    expect(result.statusCode).toBe(404);
    expect(result.body).toEqual({ message: "Resource not found" });
  });

  it("handles ZodError with 400 and validation issues", () => {
    const { res, result } = createMockResponse();
    const zodErr = new ZodError([
      {
        code: "custom",
        path: ["email"],
        message: "Invalid email",
      },
    ]);

    errorHandler(zodErr, {} as Request, res, (() => {}) as NextFunction);

    expect(result.statusCode).toBe(400);
    expect(result.body).toEqual({
      message: "Validation failed",
      errors: zodErr.issues,
    });
  });

  it("handles Prisma P2002 unique constraint error with 409", () => {
    const { res, result } = createMockResponse();
    const prismaErr = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed",
      { code: "P2002", clientVersion: "7.10.1" }
    );

    errorHandler(prismaErr, {} as Request, res, (() => {}) as NextFunction);

    expect(result.statusCode).toBe(409);
    expect(result.body).toEqual({
      message: "Email or username already exists",
    });
  });

  it("returns 500 for non-P2002 Prisma known request errors", () => {
    consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {});
    const { res, result } = createMockResponse();
    const prismaErr = new Prisma.PrismaClientKnownRequestError(
      "Record not found",
      { code: "P2025", clientVersion: "7.10.1" }
    );

    errorHandler(prismaErr, {} as Request, res, (() => {}) as NextFunction);

    expect(result.statusCode).toBe(500);
    expect(result.body).toEqual({ message: "Internal server error" });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });

  it("returns 500 for unexpected errors", () => {
    consoleErrorSpy = spyOn(console, "error").mockImplementation(() => {});
    const { res, result } = createMockResponse();

    errorHandler(
      new Error("Unexpected failure"),
      {} as Request,
      res,
      (() => {}) as NextFunction
    );

    expect(result.statusCode).toBe(500);
    expect(result.body).toEqual({ message: "Internal server error" });
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });

  it("returns 200 on GET /health and catches validation errors on POST /api/auth/register", async () => {
    const health = await requestApp<{ status: string }>("GET", "/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok" });

    const invalid = await requestApp<{ message: string; errors: unknown[] }>(
      "POST",
      "/api/auth/register",
      {
        json: {
          email: "not-an-email",
          username: "ab",
          password: "123",
          displayName: "x",
        },
      }
    );

    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe("Validation failed");
    expect(invalid.body.errors.length).toBe(4);
  });
});
