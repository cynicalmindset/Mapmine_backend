import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { PassThrough } from "node:stream";
import express from "express";
import type { UploadApiResponse } from "cloudinary";
import cloudinary from "../src/config/cloudinary.js";
import { errorHandler } from "../src/middleware/error.middleware.js";
import { upload } from "../src/middleware/upload.middleware.js";
import { deleteImage, getImageUrl, uploadImage } from "../src/services/storage.service.js";
import { requestMultipart } from "./helpers/http.js";

function sendMultipart(
  app: express.Express,
  fieldName: string,
  filename: string,
  mimeType: string,
  content: Buffer
) {
  return requestMultipart("POST", "/upload", {
    targetApp: app,
    file: { fieldName, filename, mimeType, content },
  });
}

describe("upload middleware and storage service", () => {
  const spies: Array<ReturnType<typeof spyOn>> = [];

  afterEach(() => {
    while (spies.length > 0) {
      spies.pop()?.mockRestore();
    }
  });

  function createUploadTestApp() {
    const testApp = express();
    testApp.post("/upload", upload.single("image"), (req, res) => {
      res.status(200).json({
        mimetype: req.file?.mimetype,
        size: req.file?.size,
      });
    });
    testApp.use(errorHandler);
    return testApp;
  }

  it("accepts jpeg, png, and webp images in upload middleware", async () => {
    const testApp = createUploadTestApp();

    for (const mime of ["image/jpeg", "image/png", "image/webp"]) {
      const res = await sendMultipart(
        testApp,
        "image",
        "avatar.bin",
        mime,
        Buffer.from("fake-image-bytes")
      );
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ mimetype: mime, size: 16 });
    }
  });

  it("rejects unsupported MIME types with 400 Invalid image type", async () => {
    const testApp = createUploadTestApp();
    const res = await sendMultipart(
      testApp,
      "image",
      "anim.gif",
      "image/gif",
      Buffer.from("GIF89a")
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Invalid image type" });
  });

  it("rejects files larger than 5MB with 413 via MulterError handler", async () => {
    const testApp = createUploadTestApp();
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 0x41);
    const res = await sendMultipart(
      testApp,
      "image",
      "huge.png",
      "image/png",
      oversized
    );

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ message: "File too large" });
  });

  it("uploads image buffer with authenticated Cloudinary options and resolves result", async () => {
    const mockResult = {
      public_id: "mapmine/avatars/abc",
      secure_url: "https://res.cloudinary.com/demo/image/authenticated/abc.webp",
    } as UploadApiResponse;

    let capturedOptions: unknown;
    let capturedBuffer: Buffer | undefined;

    const spy = spyOn(cloudinary.uploader, "upload_stream").mockImplementation(((
      options: unknown,
      cb?: (err?: unknown, res?: UploadApiResponse) => void
    ) => {
      capturedOptions = options;
      const stream = new PassThrough();
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("finish", () => {
        capturedBuffer = Buffer.concat(chunks);
        cb?.(undefined, mockResult);
      });
      return stream as never;
    }) as typeof cloudinary.uploader.upload_stream);
    spies.push(spy);

    const input = Buffer.from("png-data");
    const result = await uploadImage(input, "avatars");

    expect(result).toBe(mockResult);
    expect(capturedBuffer?.equals(input)).toBe(true);
    expect(capturedOptions).toMatchObject({
      folder: "mapmine/avatars",
      resource_type: "image",
      type: "authenticated",
      allowed_formats: ["jpg", "png", "webp"],
    });
  });

  it("rejects uploadImage when Cloudinary returns an error or empty result", async () => {
    const errSpy = spyOn(
      cloudinary.uploader,
      "upload_stream"
    ).mockImplementation(((
      _options: unknown,
      cb?: (err?: unknown, res?: UploadApiResponse) => void
    ) => {
      const stream = new PassThrough();
      stream.on("finish", () => {
        cb?.(new Error("Cloudinary down"));
      });
      return stream as never;
    }) as typeof cloudinary.uploader.upload_stream);
    spies.push(errSpy);

    const uploadErr = await uploadImage(Buffer.from("x"), "avatars").catch(
      (e: unknown) => e
    );
    expect(uploadErr).toBeInstanceOf(Error);
    expect((uploadErr as Error).message).toBe("Image service unavailable");

    errSpy.mockRestore();
    const emptySpy = spyOn(
      cloudinary.uploader,
      "upload_stream"
    ).mockImplementation(((
      _options: unknown,
      cb?: (err?: unknown, res?: UploadApiResponse) => void
    ) => {
      const stream = new PassThrough();
      stream.on("finish", () => {
        cb?.(undefined, undefined);
      });
      return stream as never;
    }) as typeof cloudinary.uploader.upload_stream);
    spies.push(emptySpy);

    const emptyErr = await uploadImage(Buffer.from("x"), "avatars").catch(
      (e: unknown) => e
    );
    expect(emptyErr).toBeInstanceOf(Error);
    expect((emptyErr as Error).message).toBe('Image service unavailable');
  });

  it("calls cloudinary.uploader.destroy with authenticated type on deleteImage", async () => {
    const destroySpy = spyOn(
      cloudinary.uploader,
      "destroy"
    ).mockResolvedValue({ result: "ok" });
    spies.push(destroySpy);

    const res = await deleteImage("mapmine/avatars/abc");
    expect(res).toEqual({ result: "ok" });
    expect(destroySpy).toHaveBeenCalledWith("mapmine/avatars/abc", {
      type: "authenticated",
    });
  });

  it("generates a signed, HTTPS, 256x256 authenticated URL via getImageUrl", () => {
    const url = getImageUrl("mapmine/avatars/sample");

    expect(url).toMatch(
      /^https:\/\/res\.cloudinary\.com\/.+\/image\/authenticated\/s--.+--\/c_fill,h_256,w_256\/q_auto\/(?:v\d+\/)?mapmine\/avatars\/sample(?:\?.*)?$/
    );
  });
});
