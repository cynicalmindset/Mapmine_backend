import app from "./app.js";
import { prisma } from "./config/prisma.js";
import { processJob } from "./modules/rewards.js";
import { z } from "zod";
const env = z
  .object({
    JWT_SECRET: z.string().min(32),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  })
  .parse(process.env);
const server = app.listen(env.PORT);
let busy = false;
const timer = setInterval(async () => {
  if (busy) return;
  busy = true;
  try {
    for (let i = 0; i < 20 && (await processJob()); i++) {}
  } catch {
    console.warn("Worker unavailable");
  } finally {
    busy = false;
  }
}, 3000);
function stop() {
  clearInterval(timer);
  setTimeout(() => process.exit(1), 30000).unref();
  server.close(async () => {
    while (busy) await Bun.sleep(100);
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
