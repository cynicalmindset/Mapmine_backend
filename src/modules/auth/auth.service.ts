import type { registerSchema } from "./auth.schema.js";
import { atomic, lock } from "../../utils/db.js";
import { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";
import {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
} from "../../utils/token.js";

export async function register(data: z.infer<typeof registerSchema>) {
  const passwordHash = await Bun.password.hash(data.password);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: data.email.toLowerCase(),
        username: data.username.toLowerCase(),
        password_hash: passwordHash,
        profile: {
          create: { displayname: data.displayName },
        },
        stats: { create: {} },
      },
      select: {
        id: true,
        username: true,
        profile: true,
      },
    });
    await tx.job.create({ data: { kind: "badge", value: user.id } });
    return user;
  });
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (
    !user ||
    user.suspended ||
    !(await Bun.password.verify(password, user.password_hash))
  ) {
    throw new AppError(401, "Invalid credentials");
  }

  const family = crypto.randomUUID();
  const accessToken = generateAccessToken(user.id, family);
  const refreshToken = generateRefreshToken();

  await atomic(async (tx) => {
    await lock(tx, "session:" + user.id);
    if (
      !(await tx.user.findFirst({
        where: {
          id: user.id,
          suspended: false,
          password_hash: user.password_hash,
        },
      }))
    )
      throw new AppError(401, "Invalid credentials");
    await tx.session.create({
      data: {
        userId: user.id,
        family,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 30 * 86400000),
      },
    });
  });
  return { accessToken, refreshToken };
}

export async function refresh(token: string) {
  const newToken = generateRefreshToken();
  const now = new Date();

  const rotated = await atomic(async (tx) => {
    const session = await tx.session.findUnique({
      where: {
        tokenHash: hashToken(token),
      },
    });

    if (session) await lock(tx, "session:" + session.userId);
    if (session?.revokedAt) {
      await tx.session.updateMany({
        where: { family: session.family, revokedAt: null },
        data: { revokedAt: now },
      });
      return null;
    }
    if (!session || session.expiresAt <= now) {
      throw new AppError(401, "Invalid session");
    }

    const result = await tx.session.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });

    if (result.count !== 1) {
      throw new AppError(401, "Invalid session");
    }

    await tx.session.create({
      data: {
        userId: session.userId,
        family: session.family,
        tokenHash: hashToken(newToken),
        expiresAt: new Date(now.getTime() + 30 * 86400000),
      },
    });

    return {
      accessToken: generateAccessToken(session.userId, session.family),
      refreshToken: newToken,
    };
  });
  if (!rotated) throw new AppError(401, "Invalid session");
  return rotated;
}

export async function logout(token: string) {
  await atomic(async (tx) => {
    const s = await tx.session.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!s) return;
    await lock(tx, "session:" + s.userId);
    await tx.session.updateMany({
      where: { family: s.family, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
}
