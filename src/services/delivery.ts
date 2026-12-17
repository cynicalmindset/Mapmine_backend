import { createHmac, randomBytes } from "node:crypto";
import { prisma } from "../config/prisma.js";
import { hashToken } from "../utils/token.js";
import { atomic, type Tx } from "../utils/db.js";
import { AppError } from "../utils/AppError.js";

function resetToken(nonce: string) {
  return createHmac("sha512", process.env.JWT_SECRET!)
    .update("mapmine-password-reset:" + nonce)
    .digest("hex");
}
export async function enqueueReset(email: string) {
  if (
    !process.env.RESET_WEBHOOK?.startsWith("https://") ||
    !process.env.RESET_KEY
  )
    throw new AppError(503, "Reset delivery unavailable");
  const nonce = randomBytes(32).toString("hex");
  const hash = hashToken(resetToken(nonce));
  await atomic(async (tx) => {
    await tx.$executeRaw`INSERT INTO "Reset"(hash,"userId",expires) SELECT ${hash},id,now()+interval '15 minutes' FROM "User" WHERE email=${email}`;
    await tx.job.create({ data: { kind: "reset", value: nonce } });
  });
}
export async function deliverReset(nonce: string) {
  const token = resetToken(nonce);
  const reset = await prisma.reset.findFirst({
    where: { hash: hashToken(token), expires: { gt: new Date() } },
    select: { User: { select: { email: true } } },
  });
  if (!reset) return;
  const endpoint = process.env.RESET_WEBHOOK;
  if (!endpoint?.startsWith("https://") || !process.env.RESET_KEY)
    throw Error("Reset delivery unavailable");
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: {
      authorization: "Bearer " + process.env.RESET_KEY,
      "content-type": "application/json",
      "idempotency-key": nonce,
    },
    body: JSON.stringify({ email: reset.User.email, token }),
  });
  if (!response.ok) {
    if (
      response.status >= 400 &&
      response.status < 500 &&
      ![408, 429].includes(response.status)
    )
      throw new AppError(400, "Permanent mail failure");
    throw Error("Retry mail delivery");
  }
}
export async function insertNotice(tx: Tx, userId: string, message: string) {
  await tx.$executeRaw`INSERT INTO "Notice"("userId",message) SELECT id,${message} FROM "User" WHERE id=${userId} AND notify`;
}
export async function notify(tx: Tx, userId: string, message: string) {
  await tx.$executeRaw`SAVEPOINT notice_write`;
  try {
    await insertNotice(tx, userId, message);
  } catch {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT notice_write`;
    await tx.job.create({
      data: { kind: "notice", value: JSON.stringify({ userId, message }) },
    });
  }
  await tx.$executeRaw`RELEASE SAVEPOINT notice_write`;
}
