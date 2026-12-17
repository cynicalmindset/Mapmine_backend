import { atomic, lock } from "../../utils/db.js";
import { AppError } from "../../utils/AppError.js";
import { calculateActivity } from "../../utils/activity.js";
import { detectClosedLoop, generateTerritory } from "../../utils/territory.js";
import { unlock } from "../exploration/exploration.service.js";
import type { Activity } from "../../generated/prisma/client.js";
export function startActivity(
  userId: string,
  category = "RUN",
  territory?: string,
) {
  return atomic(async (tx) => {
    await lock(tx, "activity:" + userId);
    if (await tx.activity.findFirst({ where: { userId, status: "ACTIVE" } }))
      throw new AppError(409, "Activity already active");
    if (
      territory &&
      !(await tx.territory.findFirst({
        where: { id: territory, approved: true, hidden: false, category },
      }))
    )
      throw new AppError(409, "Course unavailable");
    const a = await tx.activity.create({ data: { userId, category } });
    if (territory)
      await tx.attempt.create({ data: { activity: a.id, territory } });
    return a;
  });
}
type Point = {
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt: string;
};
export function syncPoints(
  userId: string,
  activityId: string,
  points: Point[],
) {
  return atomic(async (tx) => {
    await lock(tx, "activity:" + userId);
    const a = await tx.activity.findFirst({
      where: { id: activityId, userId, status: "ACTIVE" },
    });
    if (!a) throw new AppError(404, "Active activity not found");
    const data = points.map((p) => ({
      ...p,
      activityId,
      recordedAt: new Date(p.recordedAt),
    }));
    if (
      data.some(
        (p) =>
          p.recordedAt < a.startedAt ||
          +p.recordedAt - +a.startedAt > 86400000 ||
          +p.recordedAt > Date.now(),
      )
    )
      throw new AppError(400, "Invalid GPS timestamps");
    const result = await tx.activityPoint.createMany({
      data,
      skipDuplicates: true,
    });
    if ((await tx.activityPoint.count({ where: { activityId } })) > 10000)
      throw new AppError(413, "Point limit exceeded");
    return result;
  });
}
function summary(a: Activity) {
  const territory =
    a.boundary && a.verification === "VERIFIED"
      ? { boundary: a.boundary, areaM2: a.enclosedAreaM2 }
      : null;
  return {
    distanceM: a.distanceM,
    maxSpeedMps: a.maxSpeedMps,
    averageSpeedMps: a.averageSpeedMps,
    durationS: a.durationS,
    isClosedLoop: a.isClosedLoop,
    territoryEligible: !!territory,
    territory,
    verification: a.verification,
    newCells: a.newCells,
    newAreaM2: a.newArea,
  };
}
export function finishActivity(userId: string, id: string) {
  return atomic(async (tx) => {
    await lock(tx, "activity:" + userId);
    const a = await tx.activity.findFirst({
      where: { id, userId },
      include: { points: { orderBy: { recordedAt: "asc" }, take: 10001 } },
    });
    if (!a || a.status === "CANCELLED")
      throw new AppError(404, "Active activity not found");
    if (a.status === "COMPLETED") return summary(a);
    if (a.points.length < 2) throw new AppError(400, "Insufficient GPS points");
    if (
      a.points.length > 10000 ||
      a.points.some(
        (p) =>
          p.recordedAt < a.startedAt ||
          +p.recordedAt > Date.now() ||
          +p.recordedAt - +a.startedAt > 86400000,
      )
    )
      throw new AppError(400, "Invalid GPS timestamps");
    const { flagged: invalid, ...stats } = calculateActivity(a.points);
    const flagged =
      invalid ||
      stats.maxSpeedMps > ({ WALK: 3, RUN: 10, CYCLE: 22 }[a.category] ?? 0);
    let polygon = null;
    if (
      !flagged &&
      a.points.length <= 2000 &&
      a.points.every((p) => p.accuracy <= 15) &&
      detectClosedLoop(a.points, stats.distanceM)
    ) {
      try {
        polygon = generateTerritory(a.points);
      } catch {
        console.warn("Polygon calculation failed");
      }
    }
    const cells = flagged ? null : await unlock(tx, userId, a.points);
    if (!flagged) {
      await tx.$executeRaw`UPDATE user_stats SET distance=distance+${stats.distanceM},speed=greatest(speed,${stats.maxSpeedMps}) WHERE "userId"=${userId}`;
      await tx.job.create({ data: { kind: "badge", value: userId } });
    }
    return summary(
      await tx.activity.update({
        where: { id },
        data: {
          ...stats,
          status: "COMPLETED",
          endedAt: new Date(),
          verification: flagged ? "FLAGGED" : "VERIFIED",
          newCells: cells?.unlockedCount ?? 0,
          newArea: cells?.newAreaM2 ?? 0,
          isClosedLoop: detectClosedLoop(a.points, stats.distanceM),
          ...(polygon
            ? {
                boundary: {
                  type: polygon.boundary.type,
                  coordinates: polygon.boundary.coordinates,
                },
                enclosedAreaM2: polygon.areaM2,
              }
            : {}),
        },
      }),
    );
  });
}
