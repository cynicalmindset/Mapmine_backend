import { afterAll, afterEach, describe, expect, it, spyOn } from "bun:test";
import { PassThrough } from "node:stream";
import type { UploadApiResponse } from "cloudinary";
import cloudinary from "../src/config/cloudinary.js";
import { prisma } from "../src/config/prisma.js";
import { getImageUrl } from "../src/services/storage.service.js";
import { requestApp, requestMultipart } from "./helpers/http.js";

// Minimal valid 1x1 PNG bytes for file-type magic-byte validation
const VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("avatar upload endpoint (POST /api/auth/me/avatar)", () => {
  const createdUserIds: string[] = [];
  const spies: Array<ReturnType<typeof spyOn>> = [];
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const email = `Avatar_${suffix}@example.com`;
  const username = `av_${suffix}`;
  const password = "Password123!";
  const displayName = "Avatar Tester";
  let accessToken = "";
  let userId = "";

  async function ensureAuth(): Promise<{ userId: string; accessToken: string }> {
    if (accessToken) {
      return { userId, accessToken };
    }
    const reg = await requestApp<{ user: { id: string } }>(
      "POST",
      "/api/auth/register",
      { json: { email, username, password, displayName } }
    );
    expect(reg.status).toBe(201);
    userId = reg.body.user.id;
    createdUserIds.push(userId);

    const login = await requestApp<{ accessToken: string }>(
      "POST",
      "/api/auth/login",
      { json: { email, password } }
    );
    expect(login.status).toBe(200);
    accessToken = login.body.accessToken;
    return { userId, accessToken };
  }

  function mockCloudinaryUpload(publicId: string) {
    const spy = spyOn(
      cloudinary.uploader,
      "upload_stream"
    ).mockImplementation(((
      _options: unknown,
      cb?: (err?: unknown, res?: UploadApiResponse) => void
    ) => {
      const stream = new PassThrough();
      stream.on("finish", () => {
        cb?.(undefined, {
          public_id: publicId,
          secure_url: `https://res.cloudinary.com/demo/image/authenticated/${publicId}.webp`,
        } as UploadApiResponse);
      });
      return stream as never;
    }) as typeof cloudinary.uploader.upload_stream);
    spies.push(spy);
    return spy;
  }

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("returns 401 when unauthenticated", async () => {
    const res = await requestMultipart<{ message: string }>(
      "POST",
      "/api/auth/me/avatar",
      {
        file: {
          fieldName: "image",
          filename: "avatar.png",
          mimeType: "image/png",
          content: VALID_PNG,
        },
      }
    );

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: "unauthorized" });
  });

  it("returns 400 when no file is provided or when magic bytes are not a valid image", async () => {
    const auth = await ensureAuth();
    const headers = { authorization: `Bearer ${auth.accessToken}` };

    const noFile = await requestMultipart<{ message: string }>(
      "POST",
      "/api/auth/me/avatar",
      { headers }
    );
    expect(noFile.status).toBe(400);
    expect(noFile.body).toEqual({ message: "Image required" });

    const spoofedBytes = await requestMultipart<{ message: string }>(
      "POST",
      "/api/auth/me/avatar",
      {
        headers,
        file: {
          fieldName: "image",
          filename: "fake.jpg",
          mimeType: "image/jpeg",
          content: Buffer.from("not-really-a-jpeg"),
        },
      }
    );
    expect(spoofedBytes.status).toBe(400);
    expect(spoofedBytes.body).toEqual({ message: "Invalid image" });
  });

  it("uploads avatar, stores avatarPublicId, clears avatarUrl, and deletes previous avatar on replace", async () => {
    const auth = await ensureAuth();
    const headers = { authorization: `Bearer ${auth.accessToken}` };

    await requestApp("PATCH", "/api/users/me", {
      headers,
      json: { avatarUrl: "https://example.com/old-avatar.png" },
    });

    const destroySpy = spyOn(
      cloudinary.uploader,
      "destroy"
    ).mockResolvedValue({ result: "ok" });
    spies.push(destroySpy);

    const firstId = `mapmine/avatars/first_${suffix}`;
    mockCloudinaryUpload(firstId);

    const firstUpload = await requestMultipart<{
      message: string;
      avatarUrl: string;
    }>("POST", "/api/auth/me/avatar", {
      headers,
      file: {
        fieldName: "image",
        filename: "avatar1.png",
        mimeType: "image/png",
        content: VALID_PNG,
      },
    });

    expect(firstUpload.status).toBe(200);
    expect(firstUpload.body.message).toBe("Avatar updated");
    expect(firstUpload.body.avatarUrl).toBe(getImageUrl(firstId));
    expect(firstUpload.body.avatarUrl).toMatch(
      /^https:\/\/res\.cloudinary\.com\/.+\/image\/authenticated\/s--.+--\/.*w_256/
    );
    expect(destroySpy).not.toHaveBeenCalled();

    const profileAfterFirst = await prisma.profile.findUnique({
      where: { userId: auth.userId },
    });
    expect(profileAfterFirst?.avatarPublicId).toBe(firstId);
    expect(profileAfterFirst?.avatarUrl).toBeNull();

    const secondId = `mapmine/avatars/second_${suffix}`;
    mockCloudinaryUpload(secondId);

    const secondUpload = await requestMultipart<{
      message: string;
      avatarUrl: string;
    }>("POST", "/api/auth/me/avatar", {
      headers,
      file: {
        fieldName: "image",
        filename: "avatar2.png",
        mimeType: "image/png",
        content: VALID_PNG,
      },
    });

    expect(secondUpload.status).toBe(200);
    expect(secondUpload.body).toEqual({
      message: "Avatar updated",
      avatarUrl: getImageUrl(secondId),
    });
    expect(destroySpy).toHaveBeenCalledTimes(1);
    expect(destroySpy).toHaveBeenCalledWith(firstId, {
      type: "authenticated",
    });

    const profileAfterSecond = await prisma.profile.findUnique({
      where: { userId: auth.userId },
    });
    expect(profileAfterSecond?.avatarPublicId).toBe(secondId);
  });
});
