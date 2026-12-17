FROM node:24-bookworm-slim AS build
COPY --from=oven/bun:1.3.14 /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN DATABASE_URL=postgresql://localhost/build node node_modules/prisma/build/index.js generate --config prisma7.config.ts && bun run tsc --noEmit
USER node
EXPOSE 3000
CMD ["bun","src/server.ts"]