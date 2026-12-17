import { test, expect, spyOn } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import cloudinary from "../src/config/cloudinary.js";
import { processJob } from "../src/modules/rewards.js";
test("PostgreSQL connection refusal returns 503", async () => {
  const r = Bun.spawnSync([process.execPath, "scripts/outage.ts"]);
  expect(r.exitCode).toBe(0);
}, 15000);
test("failed cleanup is persisted and retried", async () => {
  const job = await prisma.job.create({
    data: {
      kind: "delete",
      value: "test-" + crypto.randomUUID(),
      due: new Date(0),
    },
  });
  const destroy = spyOn(cloudinary.uploader, "destroy").mockRejectedValue(
    Error("offline"),
  );
  try {
    for (let i = 0; i < 500 && !destroy.mock.calls.length; i++)
      await processJob();
    const failed = await prisma.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(failed.tries).toBe(1);
    expect(+failed.due).toBeGreaterThan(Date.now());
    destroy.mockResolvedValue({ result: "ok" });
    await prisma.job.update({
      where: { id: job.id },
      data: { due: new Date(0) },
    });
    for (
      let i = 0;
      i < 500 && (await prisma.job.findUnique({ where: { id: job.id } }));
      i++
    )
      await processJob();
    expect(await prisma.job.findUnique({ where: { id: job.id } })).toBeNull();
  } finally {
    destroy.mockRestore();
    await prisma.job.deleteMany({ where: { id: job.id } });
  }
}, 20000);
