import { writeFileSync } from "node:fs";
const definitions = `GET !/health
GET !/ready
GET !/s/{token}
GET !/s/{token}/thumbnail
POST !auth/register email username password displayName
POST !auth/login email password
POST !auth/refresh refreshToken
POST !auth/logout refreshToken
POST auth/logout-all
POST auth/me/avatar image
POST !auth/reset/request email
POST !auth/reset/confirm token password
GET users/me
PATCH users/me displayName? bio? avatarUrl? isPublic?
DELETE users/me password
GET !users/{username}
PUT users/me/social-links platform url
DELETE users/me/social-links/{platform}
GET discover q
POST exploration/sync points
GET exploration/cells after? since? limit? bbox?
POST activities/start category?
GET activities after?
GET activities/active
GET activities/{id}
POST activities/{id}/sync points
POST activities/{id}/finish
POST activities/{id}/cancel
GET territories after? limit? bbox? lat? lng? radius?
POST territories activityId name
GET territories/{id}
POST territories/{id}/challenges category
POST challenges/{id}/complete
GET leaderboards metric? period? category? territory? offset?
POST spots name description category lat lng visibility
GET spots after? limit? bbox? lat? lng? radius?
GET spots/mine after? limit?
GET spots/saved after? limit?
GET spots/{id}
PATCH spots/{id} name? description? category? lat? lng? visibility?
DELETE spots/{id}
PUT spots/{id}/save
DELETE spots/{id}/save
POST spots/{id}/image image
GET spots/{id}/thumbnail
POST spots/{id}/shares expires?
DELETE spots/{id}/shares/{token}
GET badges
PUT badges badges
GET notifications before?
POST notifications/{id}/read
PUT preferences notify
PUT devices token
POST reports kind target reason
GET admin/events
POST admin/actions kind target reason`;
const paths = {},
  item = [];
for (const line of definitions.split("\n")) {
  const [method, key, ...fields] = line.split(" "),
    pub = key.startsWith("!"),
    k = key.replace("!", ""),
    path = k.startsWith("/") ? k : "/api/" + k;
  const parameters = Array.from(path.matchAll(/{(\w+)}/g), (m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  const op = {
    summary: method + " " + path,
    parameters,
    security: pub ? [] : [{ bearer: [] }],
    responses: {
      "2XX": { description: "Success" },
      default: { description: "Error object with message" },
    },
  };
  const request = {
    method,
    url: "{{baseUrl}}" + path.replace(/{(\w+)}/g, "{{$1}}"),
    ...(pub ? { auth: { type: "noauth" } } : {}),
  };
  const properties = {},
    required = [],
    example = {};
  for (const f of fields) {
    const n = f.replace("?", ""),
      isRequired = n === f;
    let s = {
      type: ["lat", "lng", "radius", "limit", "before", "offset"].includes(n)
        ? "number"
        : ["notify", "isPublic"].includes(n)
          ? "boolean"
          : "string",
    };
    if (n === "points")
      s = {
        type: "array",
        minItems: 1,
        maxItems: 500,
        items: {
          type: "object",
          properties: {
            latitude: { type: "number" },
            longitude: { type: "number" },
            accuracy: { type: "number" },
            recordedAt: { type: "string", format: "date-time" },
          },
          required: [
            "latitude",
            "longitude",
            "accuracy",
            ...(k.includes("activities") ? ["recordedAt"] : []),
          ],
        },
      };
    if (n === "badges") s = { type: "array", items: { type: "string" } };
    if (n === "image") s.format = "binary";
    if (method === "GET") {
      parameters.push({
        name: n,
        in: "query",
        required: isRequired,
        schema: s,
      });
      if (isRequired) request.url += "?" + n + "={{" + n + "}}";
      continue;
    }
    properties[n] = s;
    if (isRequired) required.push(n);
    example[n] =
      {
        points: [
          {
            latitude: 12,
            longitude: 2,
            accuracy: 5,
            recordedAt: "{{$isoTimestamp}}",
          },
        ],
        category: k.includes("spots") ? "park" : "RUN",
        badges: ["explorer"],
        lat: 12,
        lng: 2,
        isPublic: true,
        notify: true,
        visibility: "PRIVATE",
        platform: "github",
        name: "Test",
        description: "Sample",
        displayName: "Explorer",
        reason: "Review requested",
      }[n] ?? "{{" + n + "}}";
  }
  if (method !== "GET" && fields.length) {
    const file = !!properties.image;
    op.requestBody = {
      content: {
        [file ? "multipart/form-data" : "application/json"]: {
          schema: {
            type: "object",
            properties,
            ...(required.length ? { required } : {}),
          },
        },
      },
    };
    request.body = file
      ? {
          mode: "formdata",
          formdata: [{ key: "image", type: "file", src: [] }],
        }
      : {
          mode: "raw",
          raw: JSON.stringify(example, null, 2),
          options: { raw: { language: "json" } },
        };
  }
  (paths[path] ??= {})[method.toLowerCase()] = op;
  item.push({ name: op.summary, request });
}
const spec = {
  openapi: "3.0.3",
  info: { title: "MapMine", version: "1.0.0" },
  servers: [{ url: "http://localhost:3000" }],
  components: {
    securitySchemes: {
      bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths,
};
const post = {
  info: {
    name: "MapMine",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  auth: {
    type: "bearer",
    bearer: [{ key: "token", value: "{{accessToken}}", type: "string" }],
  },
  variable: [{ key: "baseUrl", value: "http://localhost:3000" }],
  item,
};
for (const [file, data] of Object.entries({
  "docs/openapi.json": spec,
  "docs/MapMine.postman_collection.json": post,
}))
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
console.log(item.length, "operations");
