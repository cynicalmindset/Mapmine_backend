# MapMine backend

Bun 1.3.14, Node 24 for Prisma CLI tasks, TypeScript, Express 5, Prisma 7.10.1, PostgreSQL with PostGIS, H3 and Turf. Use bun.lock for installs. The legacy npm lock is not authoritative.

## Local setup

1. Copy .env.example to .env. Supply a local development DATABASE_URL, a separate TEST_DATABASE_URL on localhost ending in /mapmine_test and a random JWT_SECRET of at least 32 characters. Keep secrets out of Git.
2. Install with `bun install --frozen-lockfile`. Provision a database with PostGIS enabled. Check backup and migration guidance in [deployment](docs/DEPLOYMENT.md).
3. Run `bun run prisma generate --config prisma7.config.ts` then `bun run prisma migrate deploy --config prisma7.config.ts` against the intended development database.
4. Run `bun scripts/backfill.ts` for existing H3 cells and `bun run dev`. Check GET /health and GET /ready on port 3000.

## Local verification

```sh
bun run test:db
bun run typecheck
bun test --coverage --timeout 20000
bun scripts/check.ts
bun run load
```

The test bootstrap needs local CREATEDB access if mapmine_test does not exist and permission to enable PostGIS. For an already provisioned test DB run `bun scripts/db.ts`. Tests, load and seed scripts use only the local mapmine_test DB. Reserve it for disposable fixtures. Use `bun scripts/seed.ts` once for sample profiles, badges, cells, a verified route, territory, challenge, notifications and spots. It generates random inaccessible passwords. Use the API to register a separate account for manual testing.

## References

- [Progress and release decision](docs/BACKEND_PROGRESS.md)
- [API and Expo examples](docs/API.md), [OpenAPI](docs/openapi.json), [Postman](docs/MapMine.postman_collection.json)
- [Architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [exploration](docs/EXPLORATION_ENGINE.md), [territories](docs/TERRITORY_ENGINE.md)
- [Security](docs/SECURITY.md), [failure handling](docs/FAILURE_HANDLING.md), [tests](docs/TEST_REPORT.md), [limitations](docs/KNOWN_LIMITATIONS.md)
