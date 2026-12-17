import { test, expect, spyOn } from "bun:test";
import { prisma } from "../src/config/prisma.js";
import { processJob } from "../src/modules/rewards.js";
import { player } from "./helpers/player.js";
test("reset webhook, token replay, session revocation and account deletion", async () => {
  const a = await player();
  const email = a.data.email;
  let token = "";
  const password = crypto.randomUUID();
  await a.api("POST", "auth/reset/request", { email }, 503);
  process.env.RESET_WEBHOOK = "https://mailer.invalid/reset";
  process.env.RESET_KEY = crypto.randomUUID();
  const mock = spyOn(globalThis, "fetch").mockImplementation((async (
    _,
    init,
  ) => {
    token = JSON.parse(String(init?.body)).token;
    return new Response(null, { status: 204 });
  }) as typeof fetch);
  try {
    await a.api("POST", "auth/reset/request", { email }, 204);
    expect(token).toBe("");
    for (let i = 0; i < 500 && !token && (await processJob()); i++) {}
    expect(token.length).toBe(128);
    await a.api("POST", "auth/reset/confirm", { token, password }, 204);
    await a.api("POST", "auth/reset/confirm", { token, password }, 400);
    await a.api("GET", "users/me", undefined, 401);
    await a.api("POST", "auth/login", a.data, 401);
    const login = await a.api("POST", "auth/login", { email, password });
    a.headers.authorization = "Bearer " + login.accessToken;
    await a.api("DELETE", "users/me", { password: "incorrect" }, 403);
    await a.api("DELETE", "users/me", { password }, 204);
    expect(await prisma.user.findUnique({ where: { id: a.id } })).toBeNull();
  } finally {
    mock.mockRestore();
    delete process.env.RESET_WEBHOOK;
    delete process.env.RESET_KEY;
    await prisma.user.deleteMany({ where: { id: a.id } });
  }
}, 15000);
test("admin audit, concurrent founder awards, suspension and moderation", async () => {
  const a = await player(),
    b = await player();
  try {
    await prisma.user.update({ where: { id: a.id }, data: { admin: true } });
    const act = (kind: string, target = b.id) =>
      a.api("POST", "admin/actions", { target, kind, reason: "fixture" }, 204);
    await Promise.all([act("founder"), act("founder")]);
    await act("eventBadge");
    expect(
      (await b.api("GET", "badges")).filter((v: any) => v.badge === "founder"),
    ).toHaveLength(1);
    const s = await b.api(
      "POST",
      "spots",
      {
        name: "point",
        lat: 4,
        lng: 4,
        category: "park",
        description: "",
        visibility: "PUBLIC",
      },
      201,
    );
    await act("hideSpot", s.id);
    await a.api("GET", "spots/" + s.id, undefined, 404);
    await act("showSpot", s.id);
    await act("suspend");
    await b.api("GET", "users/me", undefined, 403);
    await act("restore");
    await b.api("GET", "users/me", undefined, 401);
    expect(
      (await a.api("GET", "admin/events")).some((v: any) => v.target === b.id),
    ).toBeTrue();
  } finally {
    await a.remove();
    await b.remove();
  }
});
