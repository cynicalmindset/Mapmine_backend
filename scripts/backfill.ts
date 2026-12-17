import { prisma } from "../src/config/prisma.js";
import { cellToLatLng } from "h3-js";
try {
  for (;;) {
    const batch = await prisma.userCell.findMany({
      where: { lat: null },
      select: { userId: true, h3Index: true },
      take: 500,
    });
    if (!batch.length) break;
    const rows = batch.map((c) => {
      const [lat, lng] = cellToLatLng(c.h3Index);
      return { ...c, lat, lng };
    });
    await prisma.$executeRaw`UPDATE "UserCell" c SET lat=x.lat,lng=x.lng,changed=now() FROM jsonb_populate_recordset(NULL::"UserCell",${JSON.stringify(rows)}::jsonb) x WHERE c."userId"=x."userId" AND c."h3Index"=x."h3Index" AND c.lat IS NULL`;
  }
} finally {
  await prisma.$disconnect();
}
