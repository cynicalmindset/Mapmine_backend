import { prisma } from "../../config/prisma.js";
import { getCell, getCellArea } from "../../utils/h3.js";
import { cellToLatLng } from "h3-js";
import { atomic, lock, type Tx } from "../../utils/db.js";
import { z } from "zod";
type Point = {
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt?: Date | string | undefined;
};
export async function unlock(tx: Tx, userId: string, points: Point[]) {
  await lock(tx, "cells:" + userId);
  const visits = new Map<string, { h3Index: string; time: Date }>();
  for (const p of points) {
    if (p.accuracy > 30) continue;
    const h3Index = getCell(p.latitude, p.longitude);
    const time = p.recordedAt ? new Date(p.recordedAt) : new Date();
    visits.set(h3Index + ":" + (p.recordedAt ? time.getTime() : "legacy"), {
      h3Index,
      time,
    });
  }
  const fresh = await tx.visit.createManyAndReturn({
    data: Array.from(visits.keys(), (key) => ({ key, userId })),
    skipDuplicates: true,
  });
  const groups = new Map<string, number[]>();
  for (const { key } of fresh) {
    const { h3Index, time } = visits.get(key)!;
    if (!groups.has(h3Index)) groups.set(h3Index, []);
    groups.get(h3Index)!.push(+time);
  }
  const data = Array.from(groups, ([h3Index, times]) => {
    const [lat, lng] = cellToLatLng(h3Index);
    return {
      userId,
      h3Index,
      lat,
      lng,
      firstVisitedAt: new Date(Math.min(...times)),
      lastVisitedAt: new Date(Math.max(...times)),
      visitCount: times.length,
      changed: new Date(),
    };
  });
  const inserted = await tx.userCell.createManyAndReturn({
    data,
    skipDuplicates: true,
  });
  const ids = new Set(inserted.map((c) => c.h3Index));
  const updates = data.filter((c) => !ids.has(c.h3Index));
  if (updates.length)
    await tx.$executeRaw`UPDATE "UserCell" c SET "visitCount"=c."visitCount"+x."visitCount",lat=x.lat,lng=x.lng,changed=clock_timestamp(),
 "firstVisitedAt"=least(c."firstVisitedAt",x."firstVisitedAt"),"lastVisitedAt"=greatest(c."lastVisitedAt",x."lastVisitedAt")
 FROM jsonb_populate_recordset(NULL::"UserCell",${JSON.stringify(updates)}::jsonb) x WHERE c."userId"=${userId} AND c."h3Index"=x."h3Index"`;
  const newAreaM2 = inserted.reduce((s, c) => s + getCellArea(c.h3Index), 0);
  if (ids.size)
    await tx.user_stats.update({
      where: { userId },
      data: {
        totalCells: { increment: ids.size },
        areaUnlockedM2: { increment: newAreaM2 },
      },
    });
  return { newCells: [...ids], unlockedCount: ids.size, newAreaM2 };
}
export function syncExploration(userId: string, points: Point[]) {
  return atomic(async (tx) => {
    const result = await unlock(tx, userId, points);
    if (result.unlockedCount)
      await tx.job.create({ data: { kind: "badge", value: userId } });
    return result;
  });
}
export function getUnlockedCells(userId: string, query: unknown) {
  const { after, since, limit, bbox } = z
    .object({
      after: z.string().max(20).default(""),
      since: z.iso.datetime().optional(),
      limit: z.coerce.number().int().min(1).max(1000).default(500),
      bbox: z
        .string()
        .transform((s) => s.split(",").map(Number))
        .pipe(z.tuple([z.number(), z.number(), z.number(), z.number()]))
        .optional(),
    })
    .parse(query);
  return prisma.userCell.findMany({
    where: {
      userId,
      h3Index: { gt: after },
      ...(since ? { changed: { gte: new Date(since) } } : {}),
      ...(bbox
        ? {
            lng: { gte: bbox[0], lte: bbox[2] },
            lat: { gte: bbox[1], lte: bbox[3] },
          }
        : {}),
    },
    orderBy: { h3Index: "asc" },
    take: limit,
    select: {
      h3Index: true,
      visitCount: true,
      firstVisitedAt: true,
      lastVisitedAt: true,
      changed: true,
    },
  });
}
