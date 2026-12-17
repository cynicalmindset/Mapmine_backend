import { prisma } from "../config/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
export type Tx = Prisma.TransactionClient;
export async function atomic<T>(fn: (tx: Tx) => Promise<T>) {
  for (let i = 0; ; i++) {
    try {
      return await prisma.$transaction(fn, { timeout: 15000 });
    } catch (e) {
      if (i >= 3 || (e as { code?: string }).code !== "P2034") throw e;
      await Bun.sleep(25 * 2 ** i + Math.random() * 20);
    }
  }
}
export async function lock(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`;
}
