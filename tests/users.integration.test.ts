import { afterAll, describe, expect, it } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { generateAccessToken } from "../src/utils/token.js";
import { requestApp } from "./helpers/http.js";

describe("users routes integration", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `MeUser_${suffix}@Example.com`;
  const username = `me_${suffix}`;
  const password = "Password123!";
  const displayName = "Me Test User";

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("returns 401 when requesting GET /api/users/me without a token", async () => {
    const res = await requestApp<{ message: string }>("GET", "/api/users/me");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "unauthorized" });
  });

  it("returns 401 when requesting GET /api/users/me with an invalid token", async () => {
    const res = await requestApp<{ message: string }>("GET", "/api/users/me", {
      headers: { authorization: "Bearer invalid.jwt.token" },
    });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "Invalid or expired token" });
  });

  it("returns 404 when token belongs to a non-existent user", async () => {
    const token = generateAccessToken("00000000-0000-0000-0000-000000000000");
    const res = await requestApp<{ message: string }>("GET", "/api/users/me", {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "User not found" });
  });

  it("returns 200 with user profile and stats (without password_hash) for authenticated user", async () => {
    const registerRes = await requestApp<{
      user: { id: string };
    }>("POST", "/api/auth/register", {
      json: { email, username, password, displayName },
    });
    expect(registerRes.status).toBe(201);
    const userId = registerRes.body.user.id;
    createdUserIds.push(userId);

    const loginRes = await requestApp<{
      accessToken: string;
      refreshToken: string;
    }>("POST", "/api/auth/login", {
      json: { email, password },
    });
    expect(loginRes.status).toBe(200);

    const meRes = await requestApp<{
      id: string;
      username: string;
      email: string;
      password_hash?: string;
      profile: { userId: string; displayname: string } | null;
      stats: { userId: string; territories: number } | null;
    }>("GET", "/api/users/me", {
      headers: { authorization: `Bearer ${loginRes.body.accessToken}` },
    });

    expect(meRes.status).toBe(200);
    expect(meRes.body.id).toBe(userId);
    expect(meRes.body.username).toBe(username.toLowerCase());
    expect(meRes.body.email).toBe(email.toLowerCase());
    expect(meRes.body.password_hash).toBeUndefined();
    expect(meRes.body.profile?.displayname).toBe(displayName);
    expect(meRes.body.stats?.territories).toBe(0);
  });

  it("updates profile via PATCH /api/users/me and enforces validation + auth", async () => {
    const unauth = await requestApp<{ message: string }>(
      "PATCH",
      "/api/users/me",
      { json: { displayName: "No Auth" } }
    );
    expect(unauth.status).toBe(401);

    const loginRes = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } }
    );
    expect(loginRes.status).toBe(200);
    const headers = {
      authorization: `Bearer ${loginRes.body.accessToken}`,
    };

    const invalid = await requestApp<{ message: string }>(
      "PATCH",
      "/api/users/me",
      {
        headers,
        json: { avatarUrl: "not-a-url", unknownField: true },
      }
    );
    expect(invalid.status).toBe(400);
    expect(invalid.body.message).toBe("Validation failed");

    const updated = await requestApp<{
      userId: string;
      displayname: string;
      bio: string | null;
      avatarUrl: string | null;
      isPublic: boolean;
    }>("PATCH", "/api/users/me", {
      headers,
      json: {
        displayName: "Updated Runner",
        bio: "Mapping the city",
        avatarUrl: "https://example.com/avatar.png",
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.userId).toBe(createdUserIds[0]!);
    expect(updated.body.displayname).toBe("Updated Runner");
    expect(updated.body.bio).toBe("Mapping the city");
    expect(updated.body.avatarUrl).toBe("https://example.com/avatar.png");
    expect(updated.body.isPublic).toBe(true);
  });

  it("returns public profile on GET /api/users/:username and hides it when isPublic is false", async () => {
    const publicRes = await requestApp<{
      id: string;
      username: string;
      email?: string;
      password_hash?: string;
      profile: { displayname: string; bio: string | null; isPublic: boolean } | null;
      stats: { territories: number } | null;
    }>("GET", `/api/users/${username.toUpperCase()}`);

    expect(publicRes.status).toBe(200);
    expect(publicRes.body.id).toBe(createdUserIds[0]!);
    expect(publicRes.body.username).toBe(username.toLowerCase());
    expect(publicRes.body.email).toBeUndefined();
    expect(publicRes.body.password_hash).toBeUndefined();
    expect(publicRes.body.profile?.displayname).toBe("Updated Runner");
    expect(publicRes.body.stats?.territories).toBe(0);

    const loginRes = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } }
    );
    expect(loginRes.status).toBe(200);

    const hideRes = await requestApp<{ isPublic: boolean }>(
      "PATCH",
      "/api/users/me",
      {
        headers: { authorization: `Bearer ${loginRes.body.accessToken}` },
        json: { isPublic: false },
      }
    );
    expect(hideRes.status).toBe(200);
    expect(hideRes.body.isPublic).toBe(false);

    const hiddenRes = await requestApp<{ message: string }>(
      "GET",
      `/api/users/${username}`
    );
    expect(hiddenRes.status).toBe(404);
    expect(hiddenRes.body).toEqual({ message: "Profile not found" });

    const notFound = await requestApp<{ message: string }>(
      "GET",
      `/api/users/nonexistent_${suffix}`
    );
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({ message: "Profile not found" });
  });
});
