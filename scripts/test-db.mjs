import pg from "pg";
const u = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
if (
  !["localhost", "127.0.0.1"].includes(u.hostname) ||
  u.search ||
  process.env.NODE_ENV === "production"
)
  throw Error("Require local development config");
u.pathname = "/postgres";
const db = new pg.Client(u.href);
await db.connect();
if (
  !(await db.query("select 1 from pg_database where datname='mapmine_test'"))
    .rowCount
)
  await db.query("CREATE DATABASE mapmine_test");
await db.end();
u.pathname = "/mapmine_test";
const test = new pg.Client(u.href);
await test.connect();
await test.query("CREATE EXTENSION IF NOT EXISTS postgis");
await test.end();
