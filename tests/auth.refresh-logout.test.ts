import { afterAll, describe, expect, it } from "bun:test";
import jwt from "jsonwebtoken";
import { prisma } from "../src/config/prisma.js";
import { hashToken } from "../src/utils/token.js";
import { requestApp } from "./helpers/http.js";

describe("auth refresh and logout endpoints", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `RefreshUser_${suffix}@example.com`;
  const username = `rf_${suffix}`;
  const password = "Password123!";
  const displayName = "Refresh Tester";

  async function ensureUser(): Promise<string> {
    if (createdUserIds[0]) {
      return createdUserIds[0];
    }
    const res = await requestApp<{ user: { id: string } }>(
      "POST",
      "/api/auth/register",
      {
        json: { email, username, password, displayName },
      }
    );
    expect(res.status).toBe(201);
    createdUserIds.push(res.body.user.id);
    return res.body.user.id;
  }

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("returns 400 when POST /api/auth/refresh has missing or empty refreshToken", async () => {
    const missing = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: {} }
    );
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe("Validation failed");

    const empty = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: "" } }
    );
    expect(empty.status).toBe(400);
    expect(empty.body.message).toBe("Validation failed");
  });

  it("returns 401 when POST /api/auth/refresh receives an unknown or expired token", async () => {
    const userId = await ensureUser();

    const unknown = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: "does-not-exist" } }
    );
    expect(unknown.status).toBe(401);
    expect(unknown.body).toEqual({ message: "Invalid session" });

    const expiredToken = `expired_route_${suffix}`;
    await prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(expiredToken),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const expired = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: expiredToken } }
    );
    expect(expired.status).toBe(401);
    expect(expired.body).toEqual({ message: "Invalid session" });
  });

  it("rotates tokens on POST /api/auth/refresh, returns working accessToken, and rejects token reuse", async () => {
    const userId = await ensureUser();

    const loginRes = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", {
      json: { email, password },
    });
    expect(loginRes.status).toBe(200);

    const refreshRes = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/refresh", {
      json: { refreshToken: loginRes.body.refreshToken },
    });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.refreshToken).toMatch(/^[a-f0-9]{128}$/);
    expect(refreshRes.body.refreshToken).not.toBe(loginRes.body.refreshToken);

    const payload = jwt.verify(
      refreshRes.body.accessToken,
      Bun.env.JWT_SECRET!,
      { algorithms: ["HS256"] }
    ) as jwt.JwtPayload;
    expect(payload.sub).toBe(userId);

    const meRes = await requestApp<{ id: string }>("GET", "/api/users/me", {
      headers: { authorization: `Bearer ${refreshRes.body.accessToken}` },
    });
    expect(meRes.status).toBe(200);
    expect(meRes.body.id).toBe(userId);

    const oldSession = await prisma.session.findUnique({
      where: { tokenHash: hashToken(loginRes.body.refreshToken) },
    });
    expect(oldSession?.revokedAt).not.toBeNull();

    const reuseRes = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: loginRes.body.refreshToken } }
    );
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body).toEqual({ message: "Invalid session" });
  });

  it("returns 400 when POST /api/auth/logout has missing or empty refreshToken", async () => {
    const missing = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/logout",
      { json: {} }
    );
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe("Validation failed");

    const empty = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/logout",
      { json: { refreshToken: "" } }
    );
    expect(empty.status).toBe(400);
    expect(empty.body.message).toBe("Validation failed");
  });

  it("revokes only the targeted session on POST /api/auth/logout and is idempotent", async () => {
    await ensureUser();

    const sessionA = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", { json: { email, password } });
    const sessionB = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", { json: { email, password } });

    expect(sessionA.status).toBe(200);
    expect(sessionB.status).toBe(200);

    const logoutRes = await requestApp("POST", "/api/auth/logout", {
      json: { refreshToken: sessionA.body.refreshToken },
    });
    expect(logoutRes.status).toBe(204);
    expect(logoutRes.rawBody).toBe("");

    const dbSessionA = await prisma.session.findUnique({
      where: { tokenHash: hashToken(sessionA.body.refreshToken) },
    });
    expect(dbSessionA?.revokedAt).not.toBeNull();

    const refreshAfterLogout = await requestApp<{ message: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: sessionA.body.refreshToken } }
    );
    expect(refreshAfterLogout.status).toBe(401);
    expect(refreshAfterLogout.body).toEqual({ message: "Invalid session" });

    // Idempotent second logout and unknown token logout both return 204
    const secondLogout = await requestApp("POST", "/api/auth/logout", {
      json: { refreshToken: sessionA.body.refreshToken },
    });
    expect(secondLogout.status).toBe(204);

    const unknownLogout = await requestApp("POST", "/api/auth/logout", {
      json: { refreshToken: "nonexistent-refresh-token" },
    });
    expect(unknownLogout.status).toBe(204);

    // Other active session for the same user stays valid
    const refreshSessionB = await requestApp<{ refreshToken: string }>(
      "POST",
      "/api/auth/refresh",
      { json: { refreshToken: sessionB.body.refreshToken } }
    );
    expect(refreshSessionB.status).toBe(200);
    expect(refreshSessionB.body.refreshToken).toMatch(/^[a-f0-9]{128}$/);
  });
});
