import { z } from "zod";
const milestones = z
  .object({
    BADGE_DISTANCE: z.coerce.number().positive().default(1000),
    BADGE_AREA: z.coerce.number().positive().default(10000),
    BADGE_SPEED: z.coerce.number().positive().default(5),
    BADGE_DAYS: z.coerce.number().int().positive().default(7),
  })
  .parse(process.env);
export function rarity(badge: string) {
  if (["first100", "founder"].includes(badge) || badge.startsWith("event-"))
    return "limited";
  return ["conquest", "seven-days", "swift"].includes(badge)
    ? "rare"
    : "common";
}
import { prisma } from "../config/prisma.js";
import { atomic, type Tx } from "../utils/db.js";
import { deleteImage } from "../services/storage.service.js";
import { notify, insertNotice, deliverReset } from "../services/delivery.js";
import { AppError } from "../utils/AppError.js";
export async function award(tx: Tx, userId: string, badge: string) {
  const result = await tx.award.createMany({
    data: [{ userId, badge }],
    skipDuplicates: true,
  });
  if (result.count) await notify(tx, userId, "Badge earned: " + badge);
}
export function eligible(
  distance: number,
  area: number,
  speed: number,
  owned: number,
) {
  return [
    distance >= milestones.BADGE_DISTANCE && "1km",
    area >= milestones.BADGE_AREA && "hectare",
    speed >= milestones.BADGE_SPEED && "swift",
    owned > 0 && "owner",
    distance > 0 && "explorer",
  ].filter((s): s is string => !!s);
}
async function evaluate(tx: Tx, userId: string) {
  const u = await tx.user.findUnique({
    where: { id: userId },
    include: { stats: true },
  });
  if (!u?.stats) return;
  const { distance, areaUnlockedM2, speed, territories } = u.stats;
  const badges = eligible(distance, areaUnlockedM2, speed, territories);
  if (u.signup && u.signup <= 100) badges.push("first100");
  if (
    await tx.attempt.findFirst({ where: { won: true, Activity: { userId } } })
  )
    badges.push("conquest");
  const [days] = await tx.$queryRaw<
    { n: number }[]
  >`SELECT count(distinct "endedAt"::date)::int n FROM "Activity" WHERE "userId"=${userId} AND verification='VERIFIED'`;
  if (days!.n >= milestones.BADGE_DAYS) badges.push("seven-days");
  for (const badge of badges) await award(tx, userId, badge);
}
export async function processJob() {
  const job = await atomic(async (tx) => {
    const rows = await tx.$queryRaw<
      { id: number; kind: string; value: string; tries: number }[]
    >`UPDATE "Job" SET due=now()+interval '2 minutes',tries=tries+1 WHERE id=(SELECT id FROM "Job" WHERE due<=now() AND tries<8 ORDER BY due,id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`;
    return rows[0];
  });
  if (!job) return false;
  try {
    if (job.kind === "delete") await deleteImage(job.value);
    else if (job.kind === "reset") await deliverReset(job.value);
    else if (job.kind === "notice") {
      const { userId, message } = JSON.parse(job.value);
      await atomic(async (tx) => {
        const claimed = await tx.job.deleteMany({
          where: { id: job.id, tries: job.tries },
        });
        if (claimed.count) await insertNotice(tx, userId, message);
      });
      return true;
    } else if (job.kind === "badge")
      await atomic((tx) => evaluate(tx, job.value));
    else throw new AppError(400, "Unsupported job");
    await prisma.job.delete({ where: { id: job.id } });
  } catch (error) {
    console.warn("Job failed", job.id);
    await prisma.job.update({
      where: { id: job.id },
      data: {
        ...(error instanceof AppError && error.statusCode === 400
          ? { tries: 8 }
          : {}),
        due: new Date(Date.now() + 1000 * 2 ** job.tries),
      },
    });
  }
  return true;
}
