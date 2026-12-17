# MapMine engineering report

**Release decision — hold production rollout.** Local verification covers PostgreSQL and PostGIS, the HTTP API and mock providers. See [test evidence](TEST_REPORT.md), [deployment](DEPLOYMENT.md), [endpoint contracts](API.md) and [limitations](KNOWN_LIMITATIONS.md).

## Audit and changes

- [x] Reviewed the original Prisma schema, nine migration directories, controllers, middleware, services, helpers, tests, installed packages and environment wiring. Preserved uncommitted activity and exploration work. No Expo app was present.
- [x] Confirmed the original milestone ended at polygon generation. Added persisted territories, spatial overlap detection, challenge attempts and ownership history.
- [x] Replaced unbounded cell reads and replayed visit increments with bounded cursors and unique dated visit receipts. Integrated verified completion with H3 writes. Added controller-side schema checks and transaction locks.
- [x] Fixed implausible speeds counting toward stats. Replaced a test that expected 111 metres in 10 ms to be valid with realistic timing and a dedicated jump rejection test. Preserved the distinction between return to start and valid territory.
- [x] Fixed incomplete JWT revocation, refresh reuse, unbounded CORS, raw exception logging, invalid JSON status handling and stale avatar replacements. Added a protected thumbnail endpoint. Removed the misspelled social-link deletion helper.
- [x] Added three SQL migrations. The first new migration ran against local development mapmine when the CLI inherited its original URL. It added tables, columns and constraints. The dedicated config now explicitly targets mapmine_test. The other two migrations and all test fixtures ran against mapmine_test. No reset or production deployment was run.
- [x] Generated Prisma client, validated schema and migration state, type checked, ran tests and measured loopback load. The original package versions remain in use. Added a matching Prisma CLI dev dependency, Supertest, types and Prettier.
- [ ] Verify live credentials, physical-device behavior, provider policies, cloud cleanup and production-scale migration/recovery.
- [ ] Run container startup, CI and sustained load against a representative staging dataset.

## Feature classification

Checked entries have local tests or direct command evidence. Each label applies only to the behavior named in that entry.

| Area | Status | Scope |
|---|---|---|
| A | COMPLETE AND VERIFIED | Registration, normalized duplicates, password hashing, login, expiry, bearer protection, rotating refresh, reuse rejection, logout, all-device revocation, basic deletion and one-use reset with mocked mail |
| A | IMPLEMENTED BUT NOT VERIFIED | IP throttling under multiple clients, account archival with active competition, every logout/rotation interleaving |
| A | BLOCKED | Live reset webhook and inbox delivery |
| B | COMPLETE AND VERIFIED | Public and private profiles, username at registration, display name, bio, social links, stats isolation, discovery, badges and saved spots |
| B | IMPLEMENTED BUT NOT VERIFIED | Signed avatar display on actual mobile devices and historical speed reconciliation |
| C | COMPLETE AND VERIFIED | Magic-byte and size checks, mocked authenticated upload, concurrent avatar replacement, spot thumbnails, provider failure and retryable cleanup jobs |
| C | BLOCKED | Live Cloudinary transforms, deletion and authenticated delivery |
| C | NOT IMPLEMENTED | Full inventory reconciliation for uploads lost during crashes |
| D | COMPLETE AND VERIFIED | H3 resolution 11, actual cell area, replay protection, concurrent sync, sample frequency, timestamps, delayed batches, heatmap inputs, viewport, incremental and cursor reads |
| D | BLOCKED | Confirmation of frontend H3 version and resolution |
| E | COMPLETE AND VERIFIED | Start, active lookup, history, sync, finish, cancellation, deduplication, movement metrics, jumps, gaps, idempotent completion, cells and area |
| E | IMPLEMENTED BUT NOT VERIFIED | Maximum-duration and point-limit boundary behavior at scale |
| E | NOT IMPLEMENTED | Starting a new server activity entirely offline |
| F | COMPLETE AND VERIFIED | Loop gates, polygon generation, area, return gap, self-intersection, tiny, oversized and out-and-back rejection |
| F | IMPLEMENTED BUT NOT VERIFIED | Thrown Turf exception fallback, tuning under real GPS drift |
| G | COMPLETE AND VERIFIED | Creation, naming, spatial search, details, overlap conflict, concurrent registration, approval and ownership writes |
| G | IMPLEMENTED BUT NOT VERIFIED | All moderation and report variants, touching and date-line boundary cases |
| H | COMPLETE AND VERIFIED | Approval gate, tracked challenge, two-way coverage, mismatched route rejection, time score, best attempts, faster simultaneous winner, tie policy, counters, history writes and notices |
| H | IMPLEMENTED BUT NOT VERIFIED | Field suitability, category calibration and anti-spoofing heuristics |
| H | NOT IMPLEMENTED | Automatic retrospective winner repair after moderation |
| I | COMPLETE AND VERIFIED | Verified distance, weekly filtering, private-profile exclusion, course personal best ranking and personal rank |
| I | IMPLEMENTED BUT NOT VERIFIED | Speed, area, portfolio totals, category variants and deep pages under large datasets |
| J | COMPLETE AND VERIFIED | Spot creation, edits, deletion, categories, descriptions, saving, image upload with mock, private/public/unlisted handling, nearby and moderation |
| J | IMPLEMENTED BUT NOT VERIFIED | Bounding box edge cases, spot-specific report flow |
| J | NOT IMPLEMENTED | Server-side map clustering |
| K | COMPLETE AND VERIFIED | Token creation, public and unlisted sharing, HTML and JSON preview, revocation and visibility recheck |
| K | IMPLEMENTED BUT NOT VERIFIED | Expiry boundary and link revocation under concurrent privacy changes |
| K | BLOCKED | Android and iOS associations and live website routing |
| L | COMPLETE AND VERIFIED | Milestone eligibility, conquest, founder-only admin path, concurrent award uniqueness, event assignment, history and display |
| L | IMPLEMENTED BUT NOT VERIFIED | Exact first-100 cutoff under concurrent historical migration, rarity, seven-day consistency and exhausted badge retries |
| L | NOT IMPLEMENTED | Automated campaign scheduling and general badge revocation |
| M | COMPLETE AND VERIFIED | In-app capture, loss, record, challenge and award notifications, unread count, mark all, token registration, preference writes, notice fallback and concurrent retry |
| M | IMPLEMENTED BUT NOT VERIFIED | Individual reads, cursor boundaries and announcement fan-out |
| M | NOT IMPLEMENTED | Optional Expo push delivery |
| N | COMPLETE AND VERIFIED | Ordinary user denial, suspension, reinstatement, user reports, audit listing, spot moderation, territory approval and admin badge assignment |
| N | IMPLEMENTED BUT NOT VERIFIED | Flag and rejection quarantine of completed activities and winning records |
| N | NOT IMPLEMENTED | Full review case lifecycle and historical leaderboard correction tooling |
| Operations | COMPLETE AND VERIFIED | Local PostGIS migration chain, schema validation, generation, type check, test counters, health, readiness, database refusal, malformed requests, six load scenarios, Compose syntax |
| Operations | IMPLEMENTED BUT NOT VERIFIED | Dockerfile, CI workflow, graceful drain, request logging in deployment, backfill against legacy data, Swagger and Postman imports |
| Operations | BLOCKED | Docker runtime unavailable and no live deployment target validated |
| Operations | NOT IMPLEMENTED | Full OpenAPI response schemas, exhaustive negative endpoint matrix and production-scale stress testing |

## Handoff

Use .env.example, README and DEPLOYMENT.md. Required runtime values are DATABASE_URL and JWT_SECRET. Configure CORS_ORIGINS and WEB_ORIGIN explicitly. Cloudinary needs CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Reset delivery needs RESET_WEBHOOK and RESET_KEY. Use TEST_DATABASE_URL locally and POSTGRES_PASSWORD for Compose. See API.md for all routes and frontend contract changes. No Redis service or paid dependency was added.
