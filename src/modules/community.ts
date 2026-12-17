import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { atomic, lock } from "../utils/db.js";
import { AppError } from "../utils/AppError.js";
import { award, rarity } from "./rewards.js";
import { enqueueReset } from "../services/delivery.js";
import { hashToken } from "../utils/token.js";
export const community = Router(),
  reset = Router();
import { authenticate } from "../middleware/auth.middleware.js";
community.use(
  [
    "/admin",
    "/auth/logout-all",
    "/users/me",
    "/discover",
    "/notifications",
    "/devices",
    "/preferences",
    "/badges",
    "/reports",
  ],
  authenticate,
);
reset.post("/request", async (req, res) => {
  const email = z.email().parse(req.body?.email).toLowerCase();
  await enqueueReset(email);
  res.sendStatus(204);
});
reset.post("/confirm", async (req, res) => {
  const { token, password } = z
    .object({
      token: z.string().length(128),
      password: z.string().min(12).max(128),
    })
    .parse(req.body);
  const hash = hashToken(token);
  const password_hash = await Bun.password.hash(password);
  await atomic(async (tx) => {
    const key = await tx.reset.findFirst({
      where: { hash, expires: { gt: new Date() } },
    });
    if (!key) throw new AppError(400, "Invalid reset");
    const userId = key.userId;
    await lock(tx, "session:" + userId);
    await tx.reset.delete({ where: { hash } });
    await tx.reset.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { password_hash } });
    await tx.session.updateMany({
      where: { userId },
      data: { revokedAt: new Date() },
    });
  });
  res.sendStatus(204);
});
community.post("/auth/logout-all", async (_, res) => {
  await atomic(async (tx) => {
    await lock(tx, "session:" + res.locals.userId);
    await tx.session.updateMany({
      where: { userId: res.locals.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
  res.sendStatus(204);
});
community.delete("/users/me", async (req, res) => {
  const id = res.locals.userId;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    include: { profile: true },
  });
  if (
    !(await Bun.password.verify(
      z.string().min(1).parse(req.body?.password),
      user.password_hash,
    ))
  )
    throw new AppError(403, "Invalid password");
  await atomic(async (tx) => {
    await lock(tx, "session:" + id);
    await lock(tx, "registration");
    await tx.territory.updateMany({
      where: { Activity: { userId: id } },
      data: { source: null },
    });
    await tx.territory.updateMany({
      where: { owner: id },
      data: { owner: null, approved: false, hidden: true },
    });
    await tx.$executeRaw`INSERT INTO "Job"(kind,value) SELECT 'delete',image FROM "Spot" WHERE author=${id} AND image IS NOT NULL`;
    if (user.profile?.avatarPublicId)
      await tx.job.create({
        data: { kind: "delete", value: user.profile.avatarPublicId },
      });
    await tx.user.delete({ where: { id, password_hash: user.password_hash } });
  });
  res.sendStatus(204);
});
community.get("/discover", async (req, res) => {
  const prefix = z.string().min(2).max(24).regex(/^\w+$/).parse(req.query.q);
  res.json(
    await prisma.user.findMany({
      where: {
        username: { startsWith: prefix.toLowerCase() },
        profile: { isPublic: true },
        suspended: false,
      },
      select: { username: true },
      take: 30,
      orderBy: { username: "asc" },
    }),
  );
});
community.get("/notifications", async (req, res) => {
  const userId = res.locals.userId,
    before = z.coerce
      .number()
      .int()
      .positive()
      .default(2147483647)
      .parse(req.query.before);
  const [items, unread] = await prisma.$transaction([
    prisma.notice.findMany({
      where: { userId, id: { lt: before } },
      orderBy: { id: "desc" },
      take: 50,
    }),
    prisma.notice.count({ where: { userId, seen: false } }),
  ]);
  res.json({ items, unread });
});
community.post("/notifications/:id/read", async (req, res) => {
  await prisma.notice.updateMany({
    where: {
      userId: res.locals.userId,
      ...(req.params.id === "all"
        ? {}
        : { id: z.coerce.number().int().parse(req.params.id) }),
    },
    data: { seen: true },
  });
  res.sendStatus(204);
});
community.put("/preferences", async (req, res) => {
  const notify = z.boolean().parse(req.body?.notify);
  await prisma.user.update({
    where: { id: res.locals.userId },
    data: { notify },
  });
  res.sendStatus(204);
});
community.put("/devices", async (req, res) => {
  const token = z
    .string()
    .max(200)
    .regex(/^(Expo|Exponent)PushToken\[[\w-]+\]$/)
    .parse(req.body?.token);
  await prisma.device.createMany({
    data: [{ token, userId: res.locals.userId }],
    skipDuplicates: true,
  });
  res.sendStatus(204);
});
community.get("/badges", async (_, res) => {
  res.json(
    (
      await prisma.award.findMany({
        where: { userId: res.locals.userId },
        take: 100,
        orderBy: { at: "desc" },
      })
    ).map((a) => ({ ...a, rarity: rarity(a.badge) })),
  );
});
community.put("/badges", async (req, res) => {
  const badges = z.array(z.string().max(60)).max(3).parse(req.body?.badges),
    userId = res.locals.userId;
  await atomic(async (tx) => {
    await lock(tx, "display:" + userId);
    await tx.award.updateMany({ where: { userId }, data: { position: null } });
    for (const [position, badge] of badges.entries())
      await tx.award.update({
        where: { userId_badge: { userId, badge } },
        data: { position },
      });
  });
  res.sendStatus(204);
});
const event = z.object({
  target: z.uuid(),
  reason: z.string().trim().min(2).max(500),
});
community.post("/reports", async (req, res) => {
  const data = event
    .extend({ kind: z.enum(["spot", "territory", "user", "activity"]) })
    .parse(req.body);
  await prisma.event.create({ data: { ...data, actor: res.locals.userId } });
  res.sendStatus(204);
});
community.use("/admin", async (_, res, next) => {
  if (
    !(await prisma.user.findFirst({
      where: { id: res.locals.userId, admin: true, suspended: false },
    }))
  )
    throw new AppError(403, "Forbidden");
  next();
});
community.get("/admin/events", async (_, res) => {
  res.json(await prisma.event.findMany({ orderBy: { id: "desc" }, take: 100 }));
});
community.post("/admin/actions", async (req, res) => {
  const data = event
    .extend({
      kind: z.enum([
        "suspend",
        "restore",
        "hideSpot",
        "showSpot",
        "hideTerritory",
        "approve",
        "flag",
        "reject",
        "founder",
        "eventBadge",
        "announce",
      ]),
    })
    .parse(req.body);
  const { kind, target: id, reason } = data;
  await atomic(async (tx) => {
    switch (kind) {
      case "suspend":
      case "restore":
        await lock(tx, "session:" + id);
        await tx.user.update({
          where: { id },
          data: { suspended: kind === "suspend" },
        });
        await tx.session.updateMany({
          where: { userId: id },
          data: { revokedAt: new Date() },
        });
        break;
      case "hideSpot":
      case "showSpot":
        await tx.spot.update({
          where: { id },
          data: { hidden: kind === "hideSpot" },
        });
        break;
      case "approve":
      case "hideTerritory":
        await tx.territory.update({
          where: { id },
          data: { approved: kind === "approve", hidden: kind !== "approve" },
        });
        break;
      case "reject":
      case "flag":
        await tx.activity.update({
          where: { id, status: "COMPLETED" },
          data: { verification: kind === "flag" ? "FLAGGED" : "REJECTED" },
        });
        await tx.territory.updateMany({
          where: {
            OR: [
              { source: id },
              { Attempt: { some: { activity: id, won: true } } },
            ],
          },
          data: { approved: false, hidden: true },
        });
        break;
      case "founder":
      case "eventBadge":
        await award(
          tx,
          id,
          kind === "founder" ? "founder" : "event-" + reason.slice(0, 50),
        );
        break;
      case "announce":
        await tx.$executeRaw`INSERT INTO "Notice"("userId",message) SELECT id,${reason} FROM "User" WHERE notify`;
        break;
    }
    await tx.event.create({ data: { ...data, actor: res.locals.userId } });
  });
  res.sendStatus(204);
});
