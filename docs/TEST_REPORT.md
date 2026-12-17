# Final local verification

Bun 1.3.14, Node 24.13.0, Prisma 7.10.1 and PostgreSQL with PostGIS 3.7 on Windows. The integration database reported current_database() = mapmine_test. All 12 migrations were applied. A subsequent deploy found none pending. Prisma validation, client generation, TypeScript with no emit and Git whitespace checks passed. scripts/check.ts found zero discrepancies for owned territories and unlocked-cell counts and no negative distance or area in test stats.

## Bun test results

`bun test --coverage --timeout 20000` ran 67 tests across 21 files with 428 assertions in 19.89 seconds. 67 passed, 0 failed and 0 skipped. The suite ran with Windows dependency cache access because of unreadable Bun cache hard links in the sandbox. PostgreSQL transactions and PostGIS computations were real. Supertest exercised HTTP over a local listener alongside the existing Express request harness. Cloudinary and reset webhooks used deterministic doubles. The refusal probe used loopback port 1. A transaction-local temporary table deliberately rejected notification writes to verify fallback.

| Bun coverage | Functions | Lines |
|---|---:|---:|
| All loaded files | 98.50% | 99.02% |
| Authentication service | 100% | 100% |
| Exploration service | 100% | 100% |
| Activity service | 100% | 99.28% |
| Territory geometry | 100% | 97.67% |
| Game and ownership routes | 94.74% | 100% |
| Reward worker | 100% | 100% |
| Delivery service | 100% | 90.16% |

The aggregate includes loaded test files. Bun did not measure branch coverage or SQL execution paths. High line coverage does not certify adversarial correctness. The suite includes concurrent signup, refresh, H3 replay, activity finish, territory registration and capture, founder awards, image replacement and notice retry. GPS fixtures use controlled start times in the dedicated database. See BACKEND_PROGRESS.md for scenarios that remain unverified. Tests absent from the suite are not counted as skipped tests.

## Loopback load measurements

Run `bun run load` against the dedicated test database. Four independent accounts perform requests in parallel. The script times HTTP and response decoding and reports nearest-rank percentiles in milliseconds. The sample includes seeded data, 50 fixes per exploration batch and 100 fixes per completed activity. All 84 measured requests succeeded.

| Operation | Samples | p50 ms | p95 ms |
|---|---:|---:|---:|
| Login | 16 | 208.7 | 298.7 |
| GPS exploration sync | 16 | 120.1 | 176.3 |
| Activity finish | 4 | 124.6 | 125.0 |
| Territory list | 16 | 18.5 | 53.7 |
| Leaderboard | 16 | 21.1 | 33.7 |
| Public spots | 16 | 16.1 | 67.0 |

No sustained throughput, large-table plans or production capacity were measured. The finish p95 is the largest of only four observations. Load samples preceded the final reset and notice retry changes. No external provider latency is included.

## Other checks

OpenAPI and Postman JSON parsed with 56 operations each. Compose configuration passed with a temporary local password. No Docker daemon was available. The CI workflow, remote mail and image services, deep-link domains and staged deployment were not executed. No production readiness claim is made.
