import "dotenv/config";
import { v2 as cloudinary, type ConfigOptions } from "cloudinary";

const config: ConfigOptions = {};
if (Bun.env.CLOUDINARY_CLOUD_NAME) config.cloud_name = Bun.env.CLOUDINARY_CLOUD_NAME;
if (Bun.env.CLOUDINARY_API_KEY) config.api_key = Bun.env.CLOUDINARY_API_KEY;
if (Bun.env.CLOUDINARY_API_SECRET) config.api_secret = Bun.env.CLOUDINARY_API_SECRET;

cloudinary.config(config);

export default cloudinary;