import { test, expect } from "bun:test";
import { identity, player } from "./helpers/player.js";
import { requestApp } from "./helpers/http.js";
import { prisma } from "../src/config/prisma.js";
test("duplicate signup, rotation and offline replay", async () => {
  const json = identity();
  const sign = () => requestApp("POST", "/api/auth/register", { json });
  expect(
    (await Promise.all([sign(), sign()])).map((r) => r.status).sort(),
  ).toEqual([201, 409]);
  await prisma.user.delete({ where: { email: json.email } });
  const a = await player();
  try {
    const refresh = () =>
      requestApp("POST", "/api/auth/refresh", {
        json: { refreshToken: a.refreshToken },
      });
    expect(
      (await Promise.all([refresh(), refresh()])).map((r) => r.status).sort(),
    ).toEqual([200, 401]);
    const points = [
      {
        latitude: 30,
        longitude: 21,
        accuracy: 3,
        recordedAt: new Date(Date.now() - 86400000).toISOString(),
      },
    ];
    const sync = () => a.api("POST", "exploration/sync", { points });
    await Promise.all([sync(), sync(), sync()]);
    const cells = await a.api("GET", "exploration/cells?limit=1");
    expect(cells[0].visitCount).toBe(1);
    expect((await a.api("GET", "users/me")).stats.totalCells).toBe(1);
  } finally {
    await a.remove();
  }
});
