# Database

```mermaid
erDiagram
 User ||--o| Profile : has
 User ||--o| user_stats : aggregates
 User ||--o{ SocialLink : links
 User ||--o{ Session : authenticates
 User ||--o{ Reset : requests
 User ||--o{ Activity : records
 Activity ||--o{ ActivityPoint : contains
 User ||--o{ Visit : deduplicates
 User ||--o{ UserCell : discovers
 Activity o|--o| Territory : creates
 User o|--o{ Territory : owns
 Territory ||--o{ Ownership : records
 Territory ||--o{ Attempt : receives
 Activity ||--o| Attempt : backs
 User ||--o{ Spot : publishes
 User ||--o{ Saved : bookmarks
 Spot ||--o{ Saved : referenced
 Spot ||--o{ Share : resolves
 User ||--o{ Award : earns
 User ||--o{ Notice : receives
 User ||--o{ Device : registers
```

Game migration adds account flags, session families, visit receipts, geospatial tables, reports and jobs. Integrity migration allocates signup order using a locked counter and a trigger. Existing users are ordered by creation time and ID. Historical deletions cannot be inferred. Archive migration permits detaching the original activity when an account is removed. Owners who delete their account leave a hidden, unapproved course.

SQL migrations own the partial ACTIVE uniqueness constraint, GiST expression indexes, trigger and checks. Prisma introspection can infer a singular activity relation from the partial index. Review future generated diffs manually. Keep activities plural and preserve the partial index. Job and Event hold polymorphic references without cascading deletion. Audit and receipt retention require an operator policy. Raw queries bind values. Always use UTC.

Run scripts/check.ts to compare test counters with cell and owner counts. Run scripts/backfill.ts with the intended DATABASE_URL to populate missing cell centres in batches of 500. It never clears existing cells.
