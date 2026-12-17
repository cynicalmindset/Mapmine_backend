import "./isolate.js";
import { prisma } from "../src/config/prisma.js";
try {
  const [db] = await prisma.$queryRaw<
    { name: string; version: string }[]
  >`select current_database() name,postgis_version() version`;
  if (db?.name !== "mapmine_test") throw Error("Unsafe target");
  console.log(db);
  const bad = await prisma.$queryRaw<
    unknown[]
  >`SELECT s."userId" FROM user_stats s WHERE s.territories<>(SELECT count(*) FROM "Territory" t WHERE t.owner=s."userId") OR s."totalCells"<>(SELECT count(*) FROM "UserCell" c WHERE c."userId"=s."userId") OR s.distance<0 OR s."areaUnlockedM2"<0`;
  if (bad.length) throw Error("Counter mismatches: " + bad.length);
  const [applied] = await prisma.$queryRaw<
    { n: number }[]
  >`SELECT count(*)::int n FROM _prisma_migrations WHERE finished_at IS NOT NULL`;
  console.log(
    "Applied migrations",
    applied?.n,
    "counter mismatches",
    bad.length,
  );
} finally {
  await prisma.$disconnect();
}
