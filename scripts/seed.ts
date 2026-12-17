import "./isolate.js";
import { prisma } from "../src/config/prisma.js";
import { register } from "../src/modules/auth/auth.service.js";
import {
  startActivity,
  syncPoints,
  finishActivity,
} from "../src/modules/activities/activity.service.js";
import { processJob } from "../src/modules/rewards.js";
const [target] = await prisma.$queryRaw<
  { name: string }[]
>`SELECT current_database() name`;
if (target?.name !== "mapmine_test") throw Error("Use isolated database");
if (await prisma.user.findUnique({ where: { username: "samplewalker" } }))
  throw Error("Sample users already seeded");
const users = [];
for (const username of ["samplewalker", "samplechallenger"]) {
  users.push(
    await register({
      email: username + "@example.invalid",
      username,
      password: crypto.randomUUID(),
      displayName: username,
    }),
  );
}
const owner = users[0]!.id;
const a = await startActivity(owner, "WALK");
const base = Date.now() - 300000;
await prisma.activity.update({
  where: { id: a.id },
  data: { startedAt: new Date(base) },
});
await syncPoints(
  owner,
  a.id,
  Array.from({ length: 17 }, (_, i) => ({
    latitude: 50 + 0.0005 * Math.cos((i * Math.PI) / 8),
    longitude: 2 + 0.0005 * Math.sin((i * Math.PI) / 8),
    accuracy: 3,
    recordedAt: new Date(base + i * 12000).toISOString(),
  })),
);
const stats = await finishActivity(owner, a.id);
if (!stats.territory) throw Error("Ineligible seed");
const [t] = await prisma.$queryRaw<
  { id: string }[]
>`INSERT INTO "Territory"(source,name,owner,category,seconds,shape,approved) VALUES(${a.id},'Sample loop',${owner},'WALK',192,ST_GeomFromGeoJSON(${JSON.stringify(stats.territory.boundary)}),true) RETURNING id`;
await prisma.user_stats.update({
  where: { userId: owner },
  data: { territories: 1 },
});
await prisma.ownership.create({ data: { territory: t!.id, owner } });
await startActivity(users[1]!.id, "WALK", t!.id);
await prisma.spot.createMany({
  data: ["PRIVATE", "PUBLIC"].map((visibility) => ({
    name: "Sample " + visibility,
    visibility,
    lat: 50,
    lng: 2,
    author: owner,
    category: "park",
    description: "Fixture",
  })),
});
await prisma.notice.create({ data: { userId: owner, message: "Welcome" } });
for (let i = 0; i < 500 && (await processJob()); i++) {}
await prisma.$disconnect();
