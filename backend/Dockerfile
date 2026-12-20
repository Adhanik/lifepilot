# Build with the repository root as context. No secrets or local CA files are copied.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY backend ./backend
COPY src/features/assistant/assistant-schema.ts ./src/features/assistant/assistant-schema.ts
ENV NODE_ENV=production
USER node
CMD ["node", "--import", "tsx", "backend/server.ts"]
