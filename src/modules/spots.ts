import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { atomic } from "../utils/db.js";
import { AppError } from "../utils/AppError.js";
import { generateRefreshToken, hashToken } from "../utils/token.js";
import { upload } from "../middleware/upload.middleware.js";
import {
  uploadImage,
  validateImage,
  getImageUrl,
} from "../services/storage.service.js";
import { page } from "./game.js";
import type { Spot } from "../generated/prisma/client.js";
export const spots = Router();
export const preview = Router();
const schema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(40),
  description: z.string().max(500),
  visibility: z.enum(["PRIVATE", "PUBLIC", "UNLISTED"]),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
function view(s: Spot) {
  const { image, ...data } = s;
  return {
    ...data,
    thumbnail: image ? "/api/spots/" + s.id + "/thumbnail" : null,
  };
}
function missing(): never {
  throw new AppError(404, "Spot not found");
}
async function thumbnail(image: string | null) {
  if (!image) missing();
  const r = await fetch(getImageUrl(image), {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!r?.ok) throw new AppError(503, "Image service unavailable");
  const mime = r.headers.get("content-type") ?? "";
  if (!/^image\/(png|jpeg|webp)$/.test(mime))
    throw new AppError(503, "Invalid image response");
  return { data: Buffer.from(await r.arrayBuffer()), mime };
}
spots.get("/:id/thumbnail", async (req, res) => {
  const row =
    (await prisma.spot.findFirst({
      where: {
        id: req.params.id,
        hidden: false,
        OR: [{ author: res.locals.userId }, { visibility: "PUBLIC" }],
      },
    })) ?? missing();
  const result = await thumbnail(row.image);
  res.type(result.mime).send(result.data);
});
spots.post("/", async (req, res) => {
  res.status(201).json(
    view(
      await prisma.spot.create({
        data: { ...schema.parse(req.body), author: res.locals.userId },
      }),
    ),
  );
});
spots.get("/", async (req, res) => {
  const {
    after,
    limit,
    lat,
    lng,
    radius,
    bbox: [w, s, e, n],
  } = page.parse(req.query);
  const rows = await prisma.$queryRaw<
    Spot[]
  >`SELECT * FROM "Spot" WHERE NOT hidden AND visibility='PUBLIC' AND id>${after} AND lat BETWEEN ${s} AND ${n} AND lng BETWEEN ${w} AND ${e} AND (${lat ?? null}::float8 IS NULL OR ST_DWithin(ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography,ST_SetSRID(ST_MakePoint(${lng ?? 0},${lat ?? 0}),4326)::geography,${radius})) ORDER BY id LIMIT ${limit}`;
  res.json(rows.map(view));
});
spots.get(["/saved", "/mine", "/:id"], async (req, res) => {
  const { after, limit } = page.parse(req.query),
    userId = res.locals.userId;
  const rows = await prisma.spot.findMany({
    where: {
      hidden: false,
      ...(req.params.id
        ? {
            id: String(req.params.id),
            OR: [{ author: userId }, { visibility: "PUBLIC" }],
          }
        : {
            id: { gt: after },
            ...(req.path === "/mine"
              ? { author: userId }
              : { visibility: "PUBLIC", Saved: { some: { userId } } }),
          }),
    },
    take: limit,
    orderBy: { id: "asc" },
  });
  res.json(req.params.id ? view(rows[0] ?? missing()) : rows.map(view));
});
spots.patch("/:id", async (req, res) => {
  const patch = schema.partial().parse(req.body);
  const data = Object.fromEntries(
    Object.entries(patch).filter(([, v]) => v !== undefined),
  );
  res.json(
    view(
      await atomic(async (tx) => {
        const row = await tx.spot.update({
          where: {
            id: req.params.id,
            author: res.locals.userId,
            hidden: false,
          },
          data,
        });
        if (patch.visibility === "PRIVATE")
          await tx.share.deleteMany({ where: { spot: row.id } });
        return row;
      }),
    ),
  );
});
spots.delete("/:id", async (req, res) => {
  await atomic(async (tx) => {
    const s = await tx.spot.delete({
      where: { id: req.params.id, author: res.locals.userId },
    });
    if (s.image)
      await tx.job.create({ data: { kind: "delete", value: s.image } });
  });
  res.sendStatus(204);
});
spots.put("/:id/save", async (req, res) => {
  const userId = res.locals.userId,
    spot = req.params.id;
  if (
    !(await prisma.spot.findFirst({
      where: { id: spot, visibility: "PUBLIC", hidden: false },
    }))
  )
    missing();
  await prisma.saved.createMany({
    data: [{ userId, spot }],
    skipDuplicates: true,
  });
  res.sendStatus(204);
});
spots.delete("/:id/save", async (req, res) => {
  await prisma.saved.deleteMany({
    where: { spot: req.params.id, userId: res.locals.userId },
  });
  res.sendStatus(204);
});
spots.post("/:id/image", upload.single("image"), async (req, res) => {
  const id = req.params.id,
    author = res.locals.userId;
  const row =
    (await prisma.spot.findFirst({ where: { id, author, hidden: false } })) ??
    missing();
  if (!req.file) throw new AppError(400, "Image required");
  await validateImage(req.file.buffer);
  const image = (await uploadImage(req.file.buffer, "spots")).public_id;
  try {
    await atomic(async (tx) => {
      await tx.spot.update({
        where: { id, author, image: row.image, hidden: false },
        data: { image },
      });
      if (row.image)
        await tx.job.create({ data: { kind: "delete", value: row.image } });
    });
  } catch (e) {
    await prisma.job.create({ data: { kind: "delete", value: image } });
    throw e;
  }
  res.json({ thumbnail: "/api/spots/" + id + "/thumbnail" });
});
spots.post("/:id/shares", async (req, res) => {
  const spot = req.params.id,
    token = generateRefreshToken();
  const expires = z.iso
    .datetime()
    .transform((v) => new Date(v))
    .refine((v) => +v > Date.now())
    .nullable()
    .parse(req.body?.expires ?? null);
  if (
    !(await prisma.spot.findFirst({
      where: {
        id: spot,
        author: res.locals.userId,
        hidden: false,
        visibility: { in: ["PUBLIC", "UNLISTED"] },
      },
    }))
  )
    missing();
  await prisma.share.create({
    data: { spot, hash: hashToken(token), expires },
  });
  res.status(201).json({
    url:
      (process.env.WEB_ORIGIN ?? "https://mapminee.vercel.app") + "/s/" + token,
    token,
  });
});
spots.delete("/:id/shares/:token", async (req, res) => {
  await prisma.share.deleteMany({
    where: {
      spot: req.params.id,
      hash: hashToken(String(req.params.token)),
      Spot: { author: res.locals.userId },
    },
  });
  res.sendStatus(204);
});
preview.get(["/s/:token", "/s/:token/thumbnail"], async (req, res) => {
  res.set("Cache-Control", "no-store");
  const link = await prisma.share.findFirst({
    where: {
      hash: hashToken(String(req.params.token)),
      OR: [{ expires: null }, { expires: { gt: new Date() } }],
      Spot: { hidden: false, visibility: { in: ["PUBLIC", "UNLISTED"] } },
    },
    include: { Spot: true },
  });
  if (!link) missing();
  if (req.path.endsWith("/thumbnail")) {
    const result = await thumbnail(link.Spot.image);
    res.type(result.mime).send(result.data);
    return;
  }
  if (req.headers.accept?.includes("text/html"))
    res
      .type("html")
      .send(
        '<meta charset="utf-8"><title>MapMine</title><h1>' +
          link.Spot.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          "</h1><p>" +
          link.Spot.lat +
          ", " +
          link.Spot.lng +
          "</p>",
      );
  else
    res.json({
      ...view(link.Spot),
      thumbnail: link.Spot.image ? req.path + "/thumbnail" : null,
    });
});
