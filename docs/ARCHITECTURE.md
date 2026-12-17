# Service boundaries

```mermaid
flowchart LR
 Expo --> Express
 Browser --> Express
 Express --> Auth
 Auth --> Modules
 Modules --> Prisma
 Prisma --> PostgreSQL
 PostgreSQL --- PostGIS
 Modules --> H3
 Modules --> Turf
 Modules --> Cloudinary
 Modules --> ResetWebhook
 Worker --> PostgreSQL
 Worker --> Cloudinary
```

One Bun process hosts the HTTP server and polling worker. Authenticated handlers verify the JWT and an active database session family. Personal movement data belongs to the authenticated user. Registration explicitly publishes an enclosed boundary. PostGIS compares public courses. Competition never deletes cells. Notices and job creation share the business transaction. The worker evaluates badges independently and retries cleanup. Leaderboards query PostgreSQL directly.

```mermaid
sequenceDiagram
 participant Phone
 participant API
 participant DB
 Phone->>API: Start activity or challenge
 API->>DB: Lock per user and create active row
 Phone->>API: Sync dated fixes
 API->>DB: Deduplicate by activity and time
 Phone->>API: Finish
 API->>DB: Lock, compute, persist cells and result
 API-->>Phone: Return summary
 Phone->>API: Complete challenge
 API->>DB: Lock record and validate course
 API->>DB: Commit score, ownership, notices and jobs
 API-->>Phone: Return time and win status
```
