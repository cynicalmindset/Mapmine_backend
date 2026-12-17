# Deployment

1. Back up PostgreSQL and rehearse restore in staging. Verify the target URL, UTC timezone, PostGIS extension and migration history. Inspect duplicate active activities before adding active_once. Resolve conflicts explicitly with the account owner. Never run reset or schema push.
2. Set the variables in .env.example via a secret manager. Use different credentials for migrations and runtime. Allow the migration role to install PostGIS or preinstall it. Review the signup backfill with the product owner.
3. Install with Bun's frozen lockfile and generate the client. Run the test commands in README on an isolated runner. Apply `bun run prisma migrate deploy --config prisma7.config.ts` once on the intended database. Run `bun scripts/backfill.ts` and verify counts.
4. Run `bun start`. Expose the service through HTTPS. Gate traffic on /ready. Use /health for process health. Send SIGTERM and allow at least 30 seconds to drain. Watch the job backlog, rejected GPS rates, database pool and provider errors.
5. For local Compose, set POSTGRES_PASSWORD to a strong URL-safe value and configure .env. Run `docker compose build api`, `docker compose up -d db`, `docker compose run --rm api node node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts` and `docker compose up -d api`. Add Swagger with `docker compose --profile docs up -d swagger`. Allow http://localhost:8080 in local CORS. The sample DB role is for local use.
6. On failure stop rollout. Keep the previous compatible app image. Use a reviewed forward fix or restore a tested snapshot into a separate database. Do not drop tables to roll back.

Windows audit run applied 20261217110000_game to local mapmine before the dedicated config was introduced. No tests were intentionally run on that database. The next two migrations were applied only to mapmine_test. Inspect local status before using the new app against development.
