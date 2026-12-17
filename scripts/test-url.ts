export function testUrl() {
  const u = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);
  if (!["localhost", "127.0.0.1"].includes(u.hostname) || u.search)
    throw Error("Expected local test database");
  u.pathname = "/mapmine_test";
  return u.href;
}
