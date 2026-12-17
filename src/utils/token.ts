import jwt from "jsonwebtoken";
import { randomBytes, createHash } from "crypto";
import 'dotenv/config';

export function generateAccessToken(userId: string, family?: string) {
  return jwt.sign({ sub: userId, family }, Bun.env.JWT_SECRET!, {
    expiresIn: "15m",
  });
}

export function generateRefreshToken() {
  return randomBytes(64).toString("hex");
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
