import "./isolate.js";
import app from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { once } from "node:events";
const [db] = await prisma.$queryRaw<
  { name: string }[]
>`SELECT current_database() AS name`;
if (db?.name !== "mapmine_test") throw Error("Unsafe target");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
if (!address || typeof address === "string") throw Error("Missing address");
const url = "http://127.0.0.1:" + address.port + "/api/";
async function call(path: string, json?: unknown, token = "") {
  const r = await fetch(url + path, {
    method: json ? "POST" : "GET",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: json ? JSON.stringify(json) : null,
  });
  if (!r.ok) throw Error(path + " " + r.status);
  return (await r.json()) as any;
}
const ids: string[] = [];
const players: {
  email: string;
  password: string;
  token: string;
  id: string;
}[] = [];
try {
  for (let i = 0; i < 4; i++) {
    const username = "load" + crypto.randomUUID().slice(0, 8),
      email = username + "@example.com",
      password = crypto.randomUUID();
    const { user } = await call("auth/register", {
      username,
      email,
      password,
      displayName: username,
    });
    ids.push(user.id);
    const token = (await call("auth/login", { email, password })).accessToken;
    const { id } = await call("activities/start", {}, token);
    const base = Date.now() - 120000;
    await prisma.activity.update({
      where: { id },
      data: { startedAt: new Date(base) },
    });
    await call(
      "activities/" + id + "/sync",
      {
        points: Array.from({ length: 100 }, (_, j) => ({
          latitude: 10 + j * 0.00003,
          longitude: 5,
          accuracy: 4,
          recordedAt: new Date(base + j * 1000).toISOString(),
        })),
      },
      token,
    );
    players.push({ email, password, token, id });
  }
  for (const name of [
    "auth/login",
    "exploration/sync",
    "finish",
    "territories",
    "leaderboards",
    "spots",
  ]) {
    const times: number[] = [];
    for (let round = 0; round < (name === "finish" ? 1 : 4); round++)
      await Promise.all(
        players.map(async (p) => {
          const start = performance.now();
          const path =
            name === "finish" ? "activities/" + p.id + "/finish" : name;
          const body =
            name === "auth/login"
              ? { email: p.email, password: p.password }
              : name === "exploration/sync"
                ? {
                    points: Array.from({ length: 50 }, (_, i) => ({
                      latitude: 22 + i * 0.001,
                      longitude: round,
                      accuracy: 5,
                    })),
                  }
                : name === "finish"
                  ? {}
                  : undefined;
          await call(path, body, p.token);
          times.push(performance.now() - start);
        }),
      );
    times.sort((a, b) => a - b);
    console.log(
      "RESULT",
      name,
      times.length,
      times[Math.ceil(times.length / 2) - 1]!.toFixed(1),
      times[Math.ceil(times.length * 0.95) - 1]!.toFixed(1),
    );
  }
} finally {
  server.close();
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
}
