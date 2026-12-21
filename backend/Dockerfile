# Build with repository root context. Runtime excludes dev/test binaries and source secrets.
FROM node:24.22.2-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY backend ./backend
COPY src/features/assistant/assistant-schema.ts ./src/features/assistant/assistant-schema.ts
RUN ./node_modules/.bin/tsc -p backend/tsconfig.build.json

FROM node:24.22.2-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production AI_GATEWAY_HOST=0.0.0.0 GATEWAY_ENABLED=false
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist/backend-runtime ./dist/backend-runtime
COPY backend/migrations ./backend/migrations
USER node
CMD ["node", "dist/backend-runtime/backend/server.js"]
