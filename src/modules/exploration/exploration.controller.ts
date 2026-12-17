import type { Request, Response, NextFunction } from "express";
import { syncSchema } from "./exploration.schema.js";
import { getUnlockedCells, syncExploration } from "./exploration.service.js";

export async function syncController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { points } = syncSchema.parse(req.body);

    res.json(await syncExploration(res.locals.userId, points));
  } catch (err) {
    next(err);
  }
}

export async function getCellsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    res.json(await getUnlockedCells(res.locals.userId, req.query));
  } catch (err) {
    next(err);
  }
}
