import { test, expect } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { notify } from "../src/services/delivery.js";
import { processJob } from "../src/modules/rewards.js";
import { player } from "./helpers/player.js";
test("failed notice insert preserves the transaction and retries once", async () => {
  const a = await player();
  const message = "test " + crypto.randomUUID();
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`CREATE TEMP TABLE "Notice" ("userId" text,message text CHECK(false)) ON COMMIT DROP`;
      await tx.profile.update({
        where: { userId: a.id },
        data: { bio: message },
      });
      await notify(tx, a.id, message);
    });
    expect((await a.api("GET", "users/me")).profile.bio).toBe(message);
    expect(await prisma.notice.count({ where: { message } })).toBe(0);
    const job = await prisma.job.findFirstOrThrow({
      where: { kind: "notice", value: { contains: message } },
    });
    await prisma.job.update({
      where: { id: job.id },
      data: { due: new Date(0) },
    });
    await Promise.all([processJob(), processJob()]);
    expect(await prisma.notice.count({ where: { message } })).toBe(1);
  } finally {
    await a.remove();
  }
});
