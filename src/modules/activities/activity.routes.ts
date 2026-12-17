import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  finishController,
  startController,
  syncController,
} from "./activity.controller.js";

const router = Router();

router.post("/start", authenticate, startController);
router.post("/:id/sync", authenticate, syncController);
router.post("/:id/finish", authenticate, finishController);

import { prisma } from "../../config/prisma.js";
import { atomic, lock } from "../../utils/db.js";
import { AppError } from "../../utils/AppError.js";
router.get("/", authenticate, async (req, res) => {
  const after = String(req.query.after ?? "");
  res.json(
    await prisma.activity.findMany({
      where: { userId: res.locals.userId },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: 30,
      omit: { boundary: true },
      ...(after ? { cursor: { id: after }, skip: 1 } : {}),
    }),
  );
});
router.get("/:id", authenticate, async (req, res) => {
  const a = await prisma.activity.findFirst({
    where: {
      userId: res.locals.userId,
      ...(req.params.id === "active"
        ? { status: "ACTIVE" }
        : { id: req.params.id }),
    },
    include: { points: { orderBy: { recordedAt: "asc" }, take: 10000 } },
  });
  if (!a) throw new AppError(404, "Activity not found");
  res.json(a);
});
router.post("/:id/cancel", authenticate, async (req, res) => {
  const userId = res.locals.userId;
  await atomic(async (tx) => {
    await lock(tx, "activity:" + userId);
    if (
      !(
        await tx.activity.updateMany({
          where: {
            id: req.params.id,
            userId,
            status: { in: ["ACTIVE", "CANCELLED"] },
          },
          data: { status: "CANCELLED" },
        })
      ).count
    )
      throw new AppError(404, "Activity not found");
  });
  res.sendStatus(204);
});
export default router;
