export function authenticate(req: Request, res: Response, next: NextFunction) {
  verifyBearer(req, res, (err) => {
    if (err) return next(err);
    const { userId, family } = res.locals;
    prisma.user
      .findUnique({
        where: { id: userId },
        select: {
          suspended: true,
          sessions: {
            where: {
              family: typeof family === "string" ? family : "",
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
            take: 1,
          },
        },
      })
      .then((user) => {
        if (!user) return next(new AppError(404, "User not found"));
        if (user.suspended) return next(new AppError(403, "Suspended"));
        if (!user.sessions.length)
          return next(new AppError(401, "Invalid session"));
        next();
      })
      .catch(next);
  });
}

import type { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma.js";
import jwt from "jsonwebtoken";
import { AppError } from "../utils/AppError.js";

export function verifyBearer(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;

  if (!header?.startsWith("Bearer ")) {
    return next(new AppError(401, "unauthorized"));
  }

  try {
    const token = header.split(" ")[1]!;
    const payload = jwt.verify(token, Bun.env.JWT_SECRET!, {
      algorithms: ["HS256"],
    });

    if (typeof payload === "string" || typeof payload.sub !== "string") {
      return next(new AppError(401, "Invalid token"));
    }

    res.locals.userId = payload.sub;
    res.locals.family = payload.family;
    next();
  } catch (error) {
    next(new AppError(401, "Invalid or expired token"));
  }
}
