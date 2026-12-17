# API and mobile integration

[OpenAPI](openapi.json) and [Postman](MapMine.postman_collection.json) list the 56 operations. Run `bun run docs` after editing scripts/contracts.mjs. For Swagger UI see [deployment](DEPLOYMENT.md). Set Postman baseUrl, accessToken, path variables and example fields before running individual requests. Do not export actual tokens.

All routes below use /api unless an absolute root path is specified. Send JSON except for multipart image uploads. Responses use a message field on failure. Store tokens in the device secure store. Only one refresh operation should run at a time.

## Session and profile

POST auth/register accepts email, username, password and displayName. It returns 201 with user. POST auth/login accepts email and password and returns accessToken and refreshToken. POST auth/refresh accepts refreshToken and returns a new pair. POST auth/logout takes the same body. POST auth/logout-all requires a bearer token. Password recovery uses POST auth/reset/request with email and POST auth/reset/confirm with token and password. DELETE users/me requires password and authentication.

GET users/me and GET users/{username} include stats, socialLinks and selected Award rows. Private profiles hide the latter route. PATCH users/me supports displayName, bio, HTTPS avatarUrl and isPublic. Upload a file named image to POST auth/me/avatar. PUT users/me/social-links accepts platform and url. Use DELETE users/me/social-links/{platform} to remove it. GET discover?q=ab returns up to 30 public username matches.

## Expo example

```ts
async function api(path: string, accessToken: string, body?: unknown) {
  const result = await fetch(apiOrigin + "/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  if (!result.ok) throw new Error("HTTP " + result.status)
  return result.status === 204 ? null : result.json()
}
const activity = await api("activities/start", accessToken, { category: "RUN" })
// Collect fixes after start, persist the original timestamps for offline retries.
const points = fixes.filter(f => f.coords.accuracy != null && f.coords.accuracy <= 30)
  .map(f => ({ latitude: f.coords.latitude, longitude: f.coords.longitude,
    accuracy: f.coords.accuracy, recordedAt: new Date(f.timestamp).toISOString() }))
for (let i = 0; i < points.length; i += 500) {
  await api("activities/" + activity.id + "/sync", accessToken, { points: points.slice(i, i + 500) })
}
const summary = await api("activities/" + activity.id + "/finish", accessToken, {})
if (summary.territoryEligible && userConfirmedPublication) {
  await api("territories", accessToken, { activityId: activity.id, name: "Lake circuit" })
}
```

GET activities/active resumes the active record. GET activities?after={id} returns up to 30 summaries. GET activities/{id} includes points. POST activities/{id}/cancel discards the active state. Finish returns distanceM, maxSpeedMps, averageSpeedMps, durationS, newCells count, newAreaM2, verification, isClosedLoop, territoryEligible and territory. POST exploration/sync accepts a points array and returns newCells as IDs, unlockedCount and newAreaM2. See [H3 sync](EXPLORATION_ENGINE.md).

## Territories and leaderboards

GET territories and GET spots support after, limit up to 100, bbox and optional lat, lng and radius in metres up to 50000. The cursor is the last ID. GET territories/{id} includes the record and boundary. POST territories/{id}/challenges with a matching category starts an activity on an approved course. Sync and finish as above. POST challenges/{activityId}/complete returns seconds and won. A 409 on registration may include existing with id, name and approved.

GET leaderboards?metric=time&territory={id} returns personal best times. Other metrics are distance, area, speed and territories. Filter verified activities with period=week, month or all, category=WALK, RUN or CYCLE and offset in steps of 50. Ownership is a current snapshot. Results include username, rank, score and mine. The current user's eligible public rank may appear outside the page.

## Spots and application links

POST spots takes name, category, description, lat, lng and visibility PUBLIC, PRIVATE or UNLISTED. PATCH and DELETE spots/{id} require ownership. Upload multipart image to POST spots/{id}/image. Resolve thumbnail paths against the API origin with bearer headers. Use PUT or DELETE spots/{id}/save. Fetch spots/mine or spots/saved for the corresponding lists.

POST spots/{id}/shares accepts an optional expires ISO timestamp and returns token and url. DELETE spots/{id}/shares/{token} revokes it. Resolve GET /s/{token} without auth. Accept text/html for a browser preview. A hidden, expired, private or revoked resource returns 404. Proxy /s/* on WEB_ORIGIN to the API without caching, tracking or access logging. Serve /.well-known/assetlinks.json with the actual Android package and release signing certificate fingerprints. Serve /.well-known/apple-app-site-association with the Apple team and bundle IDs and /s/* path. Configure Expo intentFilters with autoVerify and iOS associatedDomains, handle incoming URLs and retest signed builds on devices. These files and the Expo app are outside this repository.

## Community and moderation

GET badges lists earned badges. PUT badges accepts an ordered badges array of up to three earned names. GET notifications?before={id} returns items and unread. POST notifications/{id}/read accepts all for the ID. PUT preferences takes a notify boolean. PUT devices accepts an Expo token. Device registration does not send push messages.

POST reports takes kind (spot, territory, activity or user), target UUID and reason. GET admin/events lists the latest 100 events. POST admin/actions takes target, reason and kind. Available kinds are suspend, restore, hideSpot, showSpot, hideTerritory, approve, flag, reject, founder, eventBadge and announce. For announce use the admin ID as target and body text as reason. Admin privileges are checked in PostgreSQL.

## Client changes

Refresh legacy JWTs, use passwords of at least ten characters at signup, page through cells, reject pre-start GPS points before upload, and treat repeated finish responses as success. HTTPS is required for external avatars. Profiles use the existing displayname spelling on reads. Unknown URLs return JSON 404.
