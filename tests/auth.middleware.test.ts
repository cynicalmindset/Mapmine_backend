import { describe, expect, it } from "bun:test";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { verifyBearer as authenticate } from "../src/middleware/auth.middleware.js";
import { AppError } from "../src/utils/AppError.js";
import { generateAccessToken } from "../src/utils/token.js";

function invokeAuthenticate(authorization?: string): {
  nextArg: unknown;
  userId: unknown;
} {
  const req = {
    headers: authorization !== undefined ? { authorization } : {},
  } as unknown as Request;

  const res = {
    locals: {} as Record<string, unknown>,
  } as unknown as Response;

  let nextArg: unknown;
  const next = ((err?: unknown) => {
    nextArg = err;
  }) as NextFunction;

  authenticate(req, res, next);
  return { nextArg, userId: res.locals.userId };
}

describe("authenticate middleware", () => {
  it("passes 401 AppError when authorization header is missing", () => {
    const { nextArg, userId } = invokeAuthenticate();

    expect(userId).toBeUndefined();
    expect(nextArg).toBeInstanceOf(AppError);
    expect((nextArg as AppError).statusCode).toBe(401);
    expect((nextArg as AppError).message).toBe("unauthorized");
  });

  it("passes 401 AppError when authorization header is not Bearer", () => {
    const { nextArg } = invokeAuthenticate("Basic abc123");

    expect(nextArg).toBeInstanceOf(AppError);
    expect((nextArg as AppError).statusCode).toBe(401);
    expect((nextArg as AppError).message).toBe("unauthorized");
  });

  it("passes 401 AppError when token is malformed or signed with wrong secret", () => {
    const malformed = invokeAuthenticate("Bearer not.a.jwt");
    expect(malformed.nextArg).toBeInstanceOf(AppError);
    expect((malformed.nextArg as AppError).statusCode).toBe(401);
    expect((malformed.nextArg as AppError).message).toBe(
      "Invalid or expired token"
    );

    const wrongSecretToken = jwt.sign({ sub: "user-1" }, "wrong-secret", {
      algorithm: "HS256",
    });
    const wrongSecret = invokeAuthenticate(`Bearer ${wrongSecretToken}`);
    expect(wrongSecret.nextArg).toBeInstanceOf(AppError);
    expect((wrongSecret.nextArg as AppError).statusCode).toBe(401);
    expect((wrongSecret.nextArg as AppError).message).toBe(
      "Invalid or expired token"
    );
  });

  it("passes 401 AppError when token is expired", () => {
    const expiredToken = jwt.sign({ sub: "user-1" }, Bun.env.JWT_SECRET!, {
      algorithm: "HS256",
      expiresIn: -10,
    });
    const { nextArg } = invokeAuthenticate(`Bearer ${expiredToken}`);

    expect(nextArg).toBeInstanceOf(AppError);
    expect((nextArg as AppError).statusCode).toBe(401);
    expect((nextArg as AppError).message).toBe("Invalid or expired token");
  });

  it("passes 401 AppError when token payload lacks a string sub", () => {
    const noSubToken = jwt.sign({ role: "user" }, Bun.env.JWT_SECRET!, {
      algorithm: "HS256",
    });
    const { nextArg, userId } = invokeAuthenticate(`Bearer ${noSubToken}`);

    expect(userId).toBeUndefined();
    expect(nextArg).toBeInstanceOf(AppError);
    expect((nextArg as AppError).statusCode).toBe(401);
    expect((nextArg as AppError).message).toBe("Invalid token");
  });

  it("sets res.locals.userId and calls next() with no error for valid token", () => {
    const token = generateAccessToken("user-abc");
    const { nextArg, userId } = invokeAuthenticate(`Bearer ${token}`);

    expect(nextArg).toBeUndefined();
    expect(userId).toBe("user-abc");
  });
});
