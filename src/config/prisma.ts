import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

import { testUrl } from "../../scripts/test-url.js";
const connectionString =
  process.env.NODE_ENV === "test" ? testUrl() : process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is not set");
}

const adapter = new PrismaPg({
  connectionString,
  max: 12,
  connectionTimeoutMillis: 3000,
  statement_timeout: 10000,
});

export const prisma = new PrismaClient({ adapter });
