# Failure handling

| Condition | Result |
|---|---|
| Invalid JSON, Zod or invalid coordinates | 400 with message |
| Missing or expired credentials | 401 |
| Suspension or ordinary admin request | 403 |
| Unknown route or concealed record | 404 |
| Duplicate registration or invalid challenge | 409 |
| Request or image too large | 413 |
| Rate window exceeded | 429 |
| Connection refused, pool timeout or provider outage | 503 |
| Unexpected failure | Generic 500 without stack or request data |

The transaction helper retries P2034 at most three times with exponential backoff and jitter. Retry only idempotent requests after an uncertain response. Check active status before starting again. Polygon exceptions keep a personal summary. A missing spatial extension blocks game routes and readiness. No Redis dependency exists.

Job uses SKIP LOCKED leases of two minutes. Retry delays double up to eight attempts. Inspect exhausted jobs, resolve the cause and requeue only after checking the target. Badge uniqueness protects repeated processing. Image replacement uses the previous ID as a comparison condition. Failed cleanup can be retried. A crash between upload and durable persistence can still leave an orphan. In-app notices are database writes inside the business transaction. A failed notice insert rolls back to a savepoint and queues a retry. Reset webhook deliveries reuse the same idempotency key and stop after permanent client errors. No push notification is sent.
