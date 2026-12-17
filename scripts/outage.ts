process.env.TEST_DATABASE_URL = "postgresql://127.0.0.1:1/mapmine_test";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = crypto.randomUUID();
const { requestApp } = await import("../tests/helpers/http.js");
for (const [method, path, json] of [
  ["GET", "/ready", null],
  [
    "POST",
    "/api/auth/login",
    { email: "outage@example.invalid", password: "unavailable" },
  ],
] as const) {
  const r = await requestApp(method, path, json ? { json } : {});
  console.log(path, r.status);
  if (r.status !== 503) process.exitCode = 1;
}
