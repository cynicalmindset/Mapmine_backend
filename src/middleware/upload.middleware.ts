import multer from "multer";
import { AppError } from "../utils/AppError.js";

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files:1, fields:0, parts:2, fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new AppError(400, "Invalid image type"));
    }
    cb(null, true);
  },
});
