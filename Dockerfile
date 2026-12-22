# Gitupcms in one container: `docker compose up -d` (see docker-compose.yml).
FROM node:24-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && pnpm prune --prod

FROM node:24-bookworm-slim
# git and pnpm: the AI Editor's previews, and "create from a template" clone and push sites.
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* \
  && npm i -g pnpm@10 && npm cache clean --force \
  && mkdir -p /data && chown node:node /data
WORKDIR /app
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./
COPY --chown=node:node apps ./apps
COPY --chown=node:node kit ./kit
COPY --chown=node:node app-kit ./app-kit
COPY --chown=node:node public ./public
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321 DB_PATH=/data/gitupcms.db PREVIEW_DIR=/data/previews
EXPOSE 4321
VOLUME /data
CMD ["node", "dist/server/entry.mjs"]
