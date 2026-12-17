import { test, expect, spyOn } from "bun:test";
import cloudinary from "../src/config/cloudinary.js";
import request from "supertest";
import app from "../src/app.js";
import { PassThrough } from "node:stream";
import { player } from "./helpers/player.js";
import { requestMultipart } from "./helpers/http.js";
import { prisma } from "../src/config/prisma.js";
test("competing avatar replacements, spot upload and provider outage", async () => {
  const a = await player(),
    b = await player();
  const file = {
    fieldName: "image",
    filename: "a.png",
    mimeType: "image/png",
    content: Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
      "hex",
    ),
  };
  let down = false;
  const destroy = spyOn(cloudinary.uploader, "destroy").mockResolvedValue({
    result: "ok",
  });
  const upload = spyOn(cloudinary.uploader, "upload_stream").mockImplementation(
    ((opts: unknown, cb: Function) => {
      const stream = new PassThrough();
      stream.on("finish", () =>
        setTimeout(
          () =>
            cb(down ? Error("unavailable") : null, {
              public_id: crypto.randomUUID(),
            }),
          50,
        ),
      );
      return stream;
    }) as typeof cloudinary.uploader.upload_stream,
  );
  try {
    const send = (path: string) =>
      requestMultipart("POST", "/api/" + path, { file, headers: a.headers });
    const results = await Promise.all([
      send("auth/me/avatar"),
      send("auth/me/avatar"),
    ]);
    expect(results.some((r) => r.status === 200)).toBeTrue();
    expect(destroy).toHaveBeenCalledTimes(1);
    const profile = await prisma.profile.findUniqueOrThrow({
      where: { userId: a.id },
    });
    expect(profile.avatarPublicId).toBeTruthy();
    expect(destroy.mock.calls[0]![0]).not.toBe(profile.avatarPublicId!);
    const s = await a.api(
      "POST",
      "spots",
      {
        visibility: "PUBLIC",
        name: "Test",
        description: "",
        category: "park",
        lat: 3,
        lng: 4,
      },
      201,
    );
    const path = "spots/" + s.id;
    expect((await send(path + "/image")).status).toBe(200);
    expect((await b.api("GET", path)).thumbnail).toBe(
      "/api/" + path + "/thumbnail",
    );
    const { token } = await a.api("POST", path + "/shares", {}, 201);
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(file.content, {
          headers: { "content-type": "image/png" },
        })) as unknown as typeof fetch,
    );
    try {
      await request(app)
        .get("/s/" + token)
        .set("Accept", "text/html")
        .expect(200);
      await request(app)
        .get("/s/" + token + "/thumbnail")
        .expect(200);
      await request(app)
        .get("/api/" + path + "/thumbnail")
        .set(b.headers)
        .expect(200);
      await a.api("PATCH", path, { visibility: "PRIVATE" });
      await request(app)
        .get("/s/" + token + "/thumbnail")
        .expect(404);
    } finally {
      fetchMock.mockRestore();
    }
    await b.api("GET", path + "/thumbnail", undefined, 404);
    down = true;
    expect((await send("auth/me/avatar")).status).toBe(503);
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { userId: a.id } }))
        .avatarPublicId,
    ).toBe(profile.avatarPublicId);
  } finally {
    upload.mockRestore();
    destroy.mockRestore();
    await a.remove();
    await b.remove();
  }
});
