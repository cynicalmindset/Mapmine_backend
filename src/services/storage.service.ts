import cloudinary from "../config/cloudinary.js";
import type { UploadApiResponse } from "cloudinary";
import { fileTypeFromBuffer } from "file-type";
import { AppError } from "../utils/AppError.js";

export function uploadImage(buffer: Buffer, folder: string) {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        timeout: 15000,
        folder: `mapmine/${folder}`,
        resource_type: "image",
        type: "authenticated",
        allowed_formats: ["jpg", "png", "webp"],
        transformation: [
          { width: 1200, height: 1200, crop: "limit" },
          { quality: "auto", fetch_format: "webp" },
        ],
      },
      (err, result) => {
        if (err) return reject(new AppError(503, "Image service unavailable"));
        if (!result)
          return reject(new AppError(503, "Image service unavailable"));
        resolve(result);
      },
    );
    stream.on("error", () =>
      reject(new AppError(503, "Image service unavailable")),
    );
    stream.end(buffer);
  }).catch(() => {
    throw new AppError(503, "Image service unavailable");
  });
}

export function deleteImage(publicId: string) {
  return cloudinary.uploader.destroy(publicId, {
    type: "authenticated",
  });
}

export async function validateImage(buffer: Buffer) {
  const type = await fileTypeFromBuffer(buffer).catch(() => undefined);

  if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type.mime)) {
    throw new AppError(400, "Invalid image");
  }
}

export function getImageUrl(publicId: string) {
  return cloudinary.url(publicId, {
    type: "authenticated",
    secure: true,
    sign_url: true,
    transformation: [
      { width: 256, height: 256, crop: "fill" },
      { quality: "auto" },
    ],
  });
}
