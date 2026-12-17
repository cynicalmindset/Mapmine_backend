import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { atomic, lock } from "../utils/db.js";
import { AppError } from "../utils/AppError.js";
import { startActivity } from "./activities/activity.service.js";
import { authenticate } from "../middleware/auth.middleware.js";
export const game = Router();
game.use(
  ["/territories", "/challenges", "/leaderboards"],
  authenticate,
  async (_, res, next) => {
    const [db] = await prisma.$queryRaw<
      { enabled: boolean }[]
    >`SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname='postgis') enabled`;
    if (!db?.enabled)
      throw new AppError(503, "Spatial verification unavailable");
    next();
  },
);
export const page = z
  .object({
    after: z.string().max(64).default(""),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radius: z.coerce.number().positive().max(50000).default(2000),
    bbox: z
      .string()
      .transform((s) => s.split(",").map(Number))
      .pipe(z.tuple([z.number(), z.number(), z.number(), z.number()]))
      .default([-180, -90, 180, 90]),
  })
  .refine((q) => (q.lat == null) === (q.lng == null));
import { notify } from "../services/delivery.js";
game.post("/territories", async (req, res) => {
  const { activityId, name } = z
    .object({ activityId: z.uuid(), name: z.string().trim().min(2).max(80) })
    .parse(req.body);
  const owner = res.locals.userId;
  const result = await atomic(async (tx) => {
    await lock(tx, "registration");
    await tx.$executeRaw`SELECT id FROM "Activity" WHERE id=${activityId} AND "userId"=${owner} FOR UPDATE`;
    const a = await tx.activity.findFirst({
      where: {
        id: activityId,
        userId: owner,
        status: "COMPLETED",
        verification: "VERIFIED",
        Attempt: null,
      },
    });
    if (!a?.boundary || a.durationS <= 0)
      throw new AppError(409, "Ineligible activity");
    const json = JSON.stringify(a.boundary);
    const [valid] = await tx.$queryRaw<
      { ok: boolean }[]
    >`SELECT ST_IsValid(g) AND ST_Area(g::geography)>0 AND ST_XMax(g)-ST_XMin(g)<180 ok FROM (SELECT ST_GeomFromGeoJSON(${json}) g) p`;
    if (!valid?.ok) throw new AppError(409, "Invalid boundary");
    const [existing] = await tx.$queryRaw<
      { id: string; name: string; hidden: boolean; approved: boolean }[]
    >`SELECT id,name,hidden,approved FROM "Territory" WHERE ST_Relate(shape,ST_SetSRID(ST_GeomFromGeoJSON(${json}),4326),'2********') AND shape && ST_GeomFromGeoJSON(${json}) LIMIT 1`;
    if (existing)
      return { conflict: true, existing: existing.hidden ? null : existing };
    const [t] = await tx.$queryRaw<
      { id: string }[]
    >`INSERT INTO "Territory"(name,source,owner,category,seconds,shape) VALUES(${name},${activityId},${owner},${a.category},${a.durationS},ST_SetSRID(ST_GeomFromGeoJSON(${json}),4326)) RETURNING id`;
    const territory = t!.id;
    await tx.ownership.create({ data: { territory, owner } });
    await tx.user_stats.update({
      where: { userId: owner },
      data: { territories: { increment: 1 } },
    });
    await tx.job.create({ data: { kind: "badge", value: owner } });
    return { id: territory, name, owner };
  });
  res.status("conflict" in result ? 409 : 201).json(result);
});
game.get(["/territories", "/territories/:id"], async (req, res) => {
  const {
    after,
    limit,
    lat,
    lng,
    radius,
    bbox: [w, s, e, n],
  } = page.parse(req.query);
  const id = req.params.id ?? null;
  const rows = await prisma.$queryRaw<
    unknown[]
  >`SELECT id,name,owner,category,seconds,approved,ST_AsGeoJSON(shape)::jsonb boundary FROM "Territory" WHERE NOT hidden AND id>${after} AND (${id}::text IS NULL OR id=${id}) AND ST_Intersects(shape,ST_MakeEnvelope(${w},${s},${e},${n},4326)) AND (${lat ?? null}::float8 IS NULL OR ST_DWithin(shape::geography,ST_SetSRID(ST_MakePoint(${lng ?? 0},${lat ?? 0}),4326)::geography,${radius})) ORDER BY id LIMIT ${limit}`;
  if (id && !rows.length) throw new AppError(404, "Territory not found");
  res.json(id ? rows[0] : rows);
});
game.post("/territories/:id/challenges", async (req, res) => {
  const category = z.enum(["WALK", "RUN", "CYCLE"]).parse(req.body?.category);
  res
    .status(201)
    .json(await startActivity(res.locals.userId, category, req.params.id));
});
export function beats(seconds: number, record: number) {
  return seconds > 0 && seconds < record;
}
game.post("/challenges/:id/complete", async (req, res) => {
  const activity = req.params.id,
    userId = res.locals.userId;
  res.json(
    await atomic(async (tx) => {
      await lock(tx, "challenge:" + activity);
      const attempt = await tx.attempt.findFirst({
        where: { activity, Activity: { userId } },
        include: { Activity: true },
      });
      if (!attempt) throw new AppError(404, "Challenge not found");
      if (attempt.seconds != null)
        return { won: attempt.won, seconds: attempt.seconds };
      const { territory, Activity: a } = attempt;
      await tx.$executeRaw`SELECT id FROM "Activity" WHERE id=${activity} FOR UPDATE`;
      if (
        !(await tx.activity.findFirst({
          where: { id: activity, verification: "VERIFIED" },
        }))
      )
        throw new AppError(409, "Activity under review");
      await tx.$executeRaw`SELECT id FROM "Territory" WHERE id=${territory} FOR UPDATE`;
      const t = await tx.territory.findUniqueOrThrow({
        where: { id: territory },
      });
      if (
        !t.approved ||
        t.hidden ||
        a.category !== t.category ||
        a.verification !== "VERIFIED" ||
        !a.boundary ||
        a.maxSpeedMps > ({ WALK: 3, RUN: 10, CYCLE: 22 }[a.category] ?? 0)
      )
        throw new AppError(409, "Ineligible challenge");
      const match =
        await tx.$queryRaw`SELECT 1 FROM "Territory",LATERAL (SELECT ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(a.boundary)}),4326) g) p
   WHERE id=${territory} AND ST_IsValid(g) AND ST_Area(ST_Intersection(g,shape)::geography)>=0.9*ST_Area(ST_Union(g,shape)::geography)
   AND ST_CoveredBy(ST_Boundary(g),ST_Buffer(ST_Boundary(shape)::geography,12)::geometry)
   AND ST_CoveredBy(ST_Boundary(shape),ST_Buffer(ST_Boundary(g)::geography,12)::geometry)
   AND abs(${a.distanceM}/ST_Perimeter(shape::geography)-1)<=0.08`;
      if (!(match as unknown[]).length)
        throw new AppError(409, "Course mismatch");
      const seconds = a.durationS,
        won = beats(seconds, t.seconds);
      if (won) {
        await tx.territory.update({
          where: { id: territory },
          data: { owner: userId, seconds },
        });
        if (t.owner !== userId) {
          if (t.owner) {
            await tx.user_stats.update({
              where: { userId: t.owner },
              data: { territories: { decrement: 1 } },
            });
            await notify(
              tx,
              t.owner,
              "Record broken and territory lost: " + t.name,
            );
          }
          await tx.user_stats.update({
            where: { userId },
            data: { territories: { increment: 1 } },
          });
          await tx.ownership.create({ data: { owner: userId, territory } });
          await notify(tx, userId, "Territory captured: " + t.name);
          await tx.job.create({ data: { kind: "badge", value: userId } });
        }
      }
      await notify(tx, userId, "Challenge completed: " + t.name);
      await tx.attempt.update({ where: { activity }, data: { seconds, won } });
      return { won, seconds };
    }),
  );
});
game.get("/leaderboards", async (req, res) => {
  const { metric, period, category, territory, offset } = z
    .object({
      metric: z
        .enum(["distance", "area", "speed", "territories", "time"])
        .default("distance"),
      period: z.enum(["week", "month", "all"]).default("all"),
      category: z.enum(["RUN", "WALK", "CYCLE"]).optional(),
      territory: z.uuid().optional(),
      offset: z.coerce.number().int().min(0).max(10000).default(0),
    })
    .parse(req.query);
  if (metric === "territories" && (period !== "all" || category || territory))
    throw new AppError(400, "Ownership is a current snapshot");
  if (metric === "time" && !territory)
    throw new AppError(400, "Course required");
  res.json(
    await prisma.$queryRaw`WITH scores AS (SELECT u.id,u.username,CASE ${metric}::text WHEN 'speed' THEN max(a."maxSpeedMps") WHEN 'area' THEN sum(a."newArea") WHEN 'territories' THEN (SELECT count(*) FROM "Territory" v WHERE v.owner=u.id AND NOT hidden) WHEN 'time' THEN -min(coalesce(c.seconds,a."durationS")) ELSE sum(a."distanceM") END score
 FROM "User" u JOIN "Profile" p ON p."userId"=u.id JOIN user_stats s ON s."userId"=u.id JOIN "Activity" a ON a."userId"=u.id LEFT JOIN "Attempt" c ON c.activity=a.id
 WHERE p."isPublic" AND NOT u.suspended AND a.verification='VERIFIED' AND (${category ?? null}::text IS NULL OR a.category=${category ?? null}) AND (${territory ?? null}::text IS NULL OR EXISTS(SELECT 1 FROM "Territory" t WHERE t.id=${territory ?? null} AND (t.source=a.id OR (c.territory=t.id AND c.seconds IS NOT NULL)) AND approved AND NOT hidden)) AND (${period}='all' OR a."endedAt">=date_trunc(nullif(${period},'all'),now())) GROUP BY u.id),
 ranked AS (SELECT username,abs(score) score,id=${res.locals.userId} mine,(row_number() over(order by score desc,id))::int rank FROM scores WHERE score IS NOT NULL)
 SELECT * FROM ranked WHERE mine OR rank BETWEEN ${offset + 1} AND ${offset + 50} ORDER BY rank`,
  );
});
