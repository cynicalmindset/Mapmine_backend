import { describe, expect, it } from "bun:test";
import jwt from "jsonwebtoken";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
} from "../src/utils/token.js";

describe("token utilities", () => {
  it("generates an HS256 access token with sub and 15m expiry", () => {
    const userId = "user-123";
    const token = generateAccessToken(userId);
    const decoded = jwt.verify(token, Bun.env.JWT_SECRET!, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;

    expect(decoded.sub).toBe(userId);
    expect(typeof decoded.iat).toBe("number");
    expect(typeof decoded.exp).toBe("number");
    expect((decoded.exp ?? 0) - (decoded.iat ?? 0)).toBe(900);
  });

  it("generates unique 128-character hex refresh tokens", () => {
    const t1 = generateRefreshToken();
    const t2 = generateRefreshToken();

    expect(t1).toMatch(/^[a-f0-9]{128}$/);
    expect(t2).toMatch(/^[a-f0-9]{128}$/);
    expect(t1).not.toBe(t2);
  });

  it("hashes tokens deterministically with SHA-256", () => {
    const token = "sample-refresh-token";
    const h1 = hashToken(token);
    const h2 = hashToken(token);
    const h3 = hashToken("different-token");

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
