import { afterAll, describe, expect, it } from "bun:test";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { logout, refresh } from "../src/modules/auth/auth.service.js";
import { AppError } from "../src/utils/AppError.js";
import { hashToken } from "../src/utils/token.js";
import { requestApp } from "./helpers/http.js";

describe("auth routes integration", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `TestUser_${suffix}@Example.com`;
  const username = `User_${suffix}`;
  const password = "Password123!";
  const displayName = "Test Runner";

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("registers a new user, creates profile and stats, and omits password_hash", async () => {
    const res = await requestApp<{
      user: {
        id: string;
        username: string;
        password_hash?: string;
        profile: { userId: string; displayname: string } | null;
      };
    }>("POST", "/api/auth/register", {
      json: { email, username, password, displayName },
    });

    expect(res.status).toBe(201);
    expect(typeof res.body.user.id).toBe("string");
    createdUserIds.push(res.body.user.id);

    expect(res.body.user.username).toBe(username.toLowerCase());
    expect(res.body.user.password_hash).toBeUndefined();
    expect(res.body.user.profile?.displayname).toBe(displayName);

    const stats = await prisma.user_stats.findUnique({
      where: { userId: res.body.user.id },
    });
    expect(stats).not.toBeNull();
    expect(stats?.territories).toBe(0);
  });

  it("returns 409 when registering with duplicate email or username", async () => {
    const dupEmail = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/register",
      {
        json: {
          email: email.toLowerCase(),
          username: `other_${suffix}`,
          password,
          displayName,
        },
      }
    );

    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body).toEqual({
      message: "Email or username already exists",
    });

    const dupUsername = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/register",
      {
        json: {
          email: `other_${suffix}@example.com`,
          username: username.toUpperCase(),
          password,
          displayName,
        },
      }
    );

    expect(dupUsername.status).toBe(409);
    expect(dupUsername.body).toEqual({
      message: "Email or username already exists",
    });
  });

  it("returns 400 on invalid login payload and 401 on wrong credentials", async () => {
    const invalidPayload = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/login",
      {
        json: { email: "bad-email", password: "123" },
      }
    );
    expect(invalidPayload.status).toBe(400);
    expect(invalidPayload.body.message).toBe("Validation failed");

    const wrongPassword = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/login",
      {
        json: { email, password: "WrongPassword!" },
      }
    );
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({ message: "Invalid credentials" });

    const unknownEmail = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/login",
      {
        json: { email: `nobody_${suffix}@example.com`, password },
      }
    );
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual({ message: "Invalid credentials" });
  });

  it("logs in with valid credentials, returns JWT + refresh token, and stores hashed session", async () => {
    const res = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", {
      json: { email: email.toUpperCase(), password },
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.accessToken).toBe("string");
    expect(res.body.refreshToken).toMatch(/^[a-f0-9]{128}$/);

    const payload = jwt.verify(res.body.accessToken, Bun.env.JWT_SECRET!, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;
    expect(payload.sub).toBe(createdUserIds[0]);

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(res.body.refreshToken) },
    });
    expect(session).not.toBeNull();
    expect(session?.userId).toBe(createdUserIds[0]);
  });

  it("rotates refresh token, revokes old session, and rejects invalid or reused tokens", async () => {
    const loginRes = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", {
      json: { email, password },
    });
    expect(loginRes.status).toBe(200);
    const oldRefreshToken = loginRes.body.refreshToken;

    const rotated = await refresh(oldRefreshToken);
    expect(typeof rotated.accessToken).toBe("string");
    expect(rotated.refreshToken).toMatch(/^[a-f0-9]{128}$/);
    expect(rotated.refreshToken).not.toBe(oldRefreshToken);

    const oldSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(oldRefreshToken) },
    });
    expect(oldSession?.revokedAt).not.toBeNull();

    const newSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(rotated.refreshToken) },
    });
    expect(newSession).not.toBeNull();
    expect(newSession?.revokedAt).toBeNull();
    expect(newSession?.userId).toBe(createdUserIds[0]);

    const reusedErr = await refresh(oldRefreshToken).catch((e: unknown) => e);
    expect(reusedErr).toBeInstanceOf(AppError);
    expect(reusedErr).toMatchObject({
      statusCode: 401,
      message: "Invalid session",
    });

    const nonexistentErr = await refresh("nonexistent-token").catch(
      (e: unknown) => e
    );
    expect(nonexistentErr).toBeInstanceOf(AppError);
    expect(nonexistentErr).toMatchObject({
      statusCode: 401,
      message: "Invalid session",
    });

    const expiredToken = `expired_${suffix}`;
    await prisma.session.create({
      data: {
        userId: createdUserIds[0]!,
        tokenHash: hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredErr = await refresh(expiredToken).catch((e: unknown) => e);
    expect(expiredErr).toBeInstanceOf(AppError);
    expect(expiredErr).toMatchObject({
      statusCode: 401,
      message: "Invalid session",
    });

    await logout(rotated.refreshToken);
    const afterLogoutErr = await refresh(rotated.refreshToken).catch(
      (e: unknown) => e
    );
    expect(afterLogoutErr).toBeInstanceOf(AppError);
    expect(afterLogoutErr).toMatchObject({
      statusCode: 401,
      message: "Invalid session",
    });
  });
});
