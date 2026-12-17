# Security and operations

Use a randomly generated JWT_SECRET, TLS, an explicit CORS_ORIGINS comma-separated allowlist and a restricted database role. HS256 access tokens last 15 minutes. Refresh tokens use 64 random bytes and SHA-256 digests, expire after 30 days and rotate once. Reuse detected after rotation revokes the family. Clients should serialize refresh calls. Legacy access tokens without a family need refresh or login. New passwords accept 10–128 characters. Reset passwords require 12–128.

Configure RESET_WEBHOOK as an operator-controlled HTTPS mail delivery endpoint. It receives a JSON email and one-time token over a bearer-authenticated request using RESET_KEY. Honor the idempotency-key header to deduplicate retries. Never log the request. The token expires after 15 minutes. Test provider timeouts and enumeration resistance before enabling it.

Bootstrap an administrator via a DBA-reviewed User.admin change after verifying account ownership. Never accept roles through profile input. Admin actions require a target UUID, reason and recognized kind. Review Event entries. Keep the database and Cloudinary keys outside the mobile build. Authenticated spot thumbnails are proxied and checked on each fetch. Redact paths, queries, authorization headers and bodies at proxies, especially /s and shares.

Helmet, 128 KiB JSON limit, 5 MiB multipart limit, type checks and a per-process IP window apply. The window allows 30 auth or 300 other requests per minute. Configure ingress rate limiting for multi-instance deployments. Verify the proxy chain before trusting forwarded addresses. GPS heuristics cannot prove physical presence.
