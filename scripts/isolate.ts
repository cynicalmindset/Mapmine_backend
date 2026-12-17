import { testUrl as local } from "./test-url.js";
if (process.env.NODE_ENV === "production")
  throw Error("Production tests forbidden");
export const testUrl = local();
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = testUrl;
process.env.JWT_SECRET = crypto.randomUUID();
process.env.CLOUDINARY_CLOUD_NAME = "fixture";
process.env.CLOUDINARY_API_SECRET = crypto.randomUUID();
process.env.CLOUDINARY_API_KEY = "fixture";
delete process.env.CLOUDINARY_URL;
delete process.env.RESET_WEBHOOK;
delete process.env.RESET_KEY;
