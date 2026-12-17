import { z } from "zod";
import type { Request, Response, NextFunction } from "express";
import {
  finishActivity,
  startActivity,
  syncPoints,
} from "./activity.service.js";
import { activityPointsSchema } from "./activity.schema.js";

export async function startController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    res.status(201).json(
      await startActivity(
        res.locals.userId,
        z
          .object({
            category: z.enum(["RUN", "WALK", "CYCLE"]).default("RUN"),
          })
          .parse(req.body ?? {}).category,
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function syncController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { points } = activityPointsSchema.parse(req.body);

    res.json(
      await syncPoints(res.locals.userId, String(req.params.id), points),
    );
  } catch (err) {
    next(err);
  }
}

export async function finishController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    res.json(await finishActivity(res.locals.userId, String(req.params.id)));
  } catch (err) {
    next(err);
  }
}
