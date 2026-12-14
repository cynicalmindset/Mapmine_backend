import { afterAll, describe, expect, it } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { requestApp } from "./helpers/http.js";

describe("users social-links endpoints", () => {
  const createdUserIds: string[] = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  async function registerAndLogin(tag: string): Promise<{
    userId: string;
    accessToken: string;
  }> {
    const email = `Social_${tag}_${suffix}@example.com`;
    const username = `soc_${tag}_${suffix}`.slice(0, 24);
    const password = "Password123!";
    const displayName = `Social ${tag}`;

    const reg = await requestApp<{ user: { id: string } }>(
      "POST",
      "/api/auth/register",
      { json: { email, username, password, displayName } }
    );
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.user.id);

    const login = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } }
    );
    expect(login.status).toBe(200);

    return { userId: reg.body.user.id, accessToken: login.body.accessToken };
  }

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("returns 401 when PUT or DELETE social-links is called without authentication", async () => {
    const putRes = await requestApp<{ message: string }>(
      "PUT",
      "/api/users/me/social-links",
      { json: { platform: "github", url: "https://github.com/mapmine" } }
    );
    expect(putRes.status).toBe(401);
    expect(putRes.body).toEqual({ message: "unauthorized" });

    const delRes = await requestApp<{ message: string }>(
      "DELETE",
      "/api/users/me/social-links/github"
    );
    expect(delRes.status).toBe(401);
    expect(delRes.body).toEqual({ message: "unauthorized" });
  });

  it("returns 400 for unsupported platforms, non-http(s) URLs, and invalid URLs", async () => {
    const { accessToken } = await registerAndLogin("val");
    const headers = { authorization: `Bearer ${accessToken}` };

    const badPlatform = await requestApp<{ message: string }>(
      "PUT",
      "/api/users/me/social-links",
      {
        headers,
        json: { platform: "facebook", url: "https://facebook.com/mapmine" },
      }
    );
    expect(badPlatform.status).toBe(400);
    expect(badPlatform.body.message).toBe("Validation failed");

    const ftpUrl = await requestApp<{ message: string }>(
      "PUT",
      "/api/users/me/social-links",
      {
        headers,
        json: { platform: "website", url: "ftp://example.com" },
      }
    );
    expect(ftpUrl.status).toBe(400);
    expect(ftpUrl.body.message).toBe("Validation failed");

    const jsUrl = await requestApp<{ message: string }>(
      "PUT",
      "/api/users/me/social-links",
      {
        headers,
        json: { platform: "website", url: "javascript:alert(1)" },
      }
    );
    expect(jsUrl.status).toBe(400);
    expect(jsUrl.body.message).toBe("Validation failed");

    const malformedUrl = await requestApp<{ message: string }>(
      "PUT",
      "/api/users/me/social-links",
      {
        headers,
        json: { platform: "github", url: "not-a-url" },
      }
    );
    expect(malformedUrl.status).toBe(400);
    expect(malformedUrl.body.message).toBe("Validation failed");
  });

  it("creates and upserts social links via PUT /api/users/me/social-links", async () => {
    const { userId, accessToken } = await registerAndLogin("put");
    const headers = { authorization: `Bearer ${accessToken}` };

    const created = await requestApp<{
      id: string;
      userId: string;
      platform: string;
      url: string;
    }>("PUT", "/api/users/me/social-links", {
      headers,
      json: { platform: "github", url: "https://github.com/original" },
    });
    expect(created.status).toBe(200);
    expect(created.body.userId).toBe(userId);
    expect(created.body.platform).toBe("github");
    expect(created.body.url).toBe("https://github.com/original");

    const updated = await requestApp<{
      id: string;
      userId: string;
      platform: string;
      url: string;
    }>("PUT", "/api/users/me/social-links", {
      headers,
      json: { platform: "github", url: "https://github.com/updated" },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.id).toBe(created.body.id);
    expect(updated.body.url).toBe("https://github.com/updated");

    const second = await requestApp<{
      id: string;
      platform: string;
      url: string;
    }>("PUT", "/api/users/me/social-links", {
      headers,
      json: { platform: "strava", url: "http://www.strava.com/athletes/1" },
    });
    expect(second.status).toBe(200);
    expect(second.body.platform).toBe("strava");

    const rows = await prisma.socialLink.findMany({ where: { userId } });
    expect(rows.length).toBe(2);
  });

  it("deletes only the user's targeted social link via DELETE and is idempotent", async () => {
    const userA = await registerAndLogin("a");
    const userB = await registerAndLogin("b");

    await requestApp("PUT", "/api/users/me/social-links", {
      headers: { authorization: `Bearer ${userA.accessToken}` },
      json: { platform: "github", url: "https://github.com/userA" },
    });
    await requestApp("PUT", "/api/users/me/social-links", {
      headers: { authorization: `Bearer ${userA.accessToken}` },
      json: { platform: "twitter", url: "https://twitter.com/userA" },
    });
    await requestApp("PUT", "/api/users/me/social-links", {
      headers: { authorization: `Bearer ${userB.accessToken}` },
      json: { platform: "github", url: "https://github.com/userB" },
    });

    const delRes = await requestApp(
      "DELETE",
      "/api/users/me/social-links/github",
      { headers: { authorization: `Bearer ${userA.accessToken}` } }
    );
    expect(delRes.status).toBe(204);
    expect(delRes.rawBody).toBe("");

    const userALinks = await prisma.socialLink.findMany({
      where: { userId: userA.userId },
    });
    expect(userALinks.length).toBe(1);
    expect(userALinks[0]?.platform).toBe("twitter");

    const userBLinks = await prisma.socialLink.findMany({
      where: { userId: userB.userId },
    });
    expect(userBLinks.length).toBe(1);
    expect(userBLinks[0]?.platform).toBe("github");

    // Idempotent second delete
    const secondDel = await requestApp(
      "DELETE",
      "/api/users/me/social-links/github",
      { headers: { authorization: `Bearer ${userA.accessToken}` } }
    );
    expect(secondDel.status).toBe(204);
  });
});
