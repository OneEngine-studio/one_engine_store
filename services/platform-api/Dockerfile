# Minimal multi-stage Alpine build: compiles TypeScript in builder, ships only runtime deps + JS.
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
COPY scripts ./scripts
RUN npx tsc --noEmit false --rootDir . --outDir dist --moduleResolution node

FROM node:22-alpine AS runtime
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force && rm -rf /root/.npm /tmp/*

COPY --from=builder /app/dist ./dist

ENV NODE_ENV=production \
    PORT=8080 \
    DB_PATH=/data/platform.db \
    DEPOT_DIR=/data/depot

RUN mkdir -p /data && chown -R node:node /data
USER node

VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["node", "dist/src/index.js"]
