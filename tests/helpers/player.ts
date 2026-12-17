import { prisma } from "../../src/config/prisma.js";
import { requestApp } from "./http.js";
import { expect } from "bun:test";
export function identity() {
  const username = "mm" + crypto.randomUUID().slice(0, 8);
  return {
    username,
    email: username + "@example.com",
    displayName: username,
    password: crypto.randomUUID(),
  };
}
export async function player() {
  const data = identity();
  const registration = await requestApp<any>("POST", "/api/auth/register", {
    json: data,
  });
  expect(registration.status).toBe(201);
  const login = await requestApp<any>("POST", "/api/auth/login", {
    json: data,
  });
  const id = registration.body.user.id as string;
  const headers = { authorization: "Bearer " + login.body.accessToken };
  async function api(
    method: string,
    path: string,
    json?: unknown,
    status = 200,
  ) {
    const r = await requestApp<any>(method, "/api/" + path, { headers, json });
    if (r.status !== status)
      throw Error(
        method +
          " " +
          path.split("/")[0] +
          " " +
          r.status +
          " " +
          r.body?.message,
      );
    return r.body;
  }
  return {
    id,
    headers,
    api,
    data,
    refreshToken: login.body.refreshToken,
    remove: () => prisma.user.delete({ where: { id } }),
  };
}
export async function course(
  api: Awaited<ReturnType<typeof player>>["api"],
  step: number,
  territory?: string,
  offset = 0,
) {
  const a = await api(
    "POST",
    territory ? "territories/" + territory + "/challenges" : "activities/start",
    { category: "RUN" },
    201,
  );
  const base = Date.now() - 200000;
  await prisma.activity.update({
    where: { id: a.id },
    data: { startedAt: new Date(base) },
  });
  const points = Array.from({ length: 17 }, (_, i) => ({
    latitude: 10 + offset + 0.0005 * Math.cos((i * Math.PI) / 8),
    longitude: 20 + 0.0005 * Math.sin((i * Math.PI) / 8),
    accuracy: 4,
    recordedAt: new Date(base + i * step).toISOString(),
  }));
  await api("POST", "activities/" + a.id + "/sync", { points });
  return a.id as string;
}
