FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY admin/package*.json ./
RUN npm ci
COPY admin/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 3001
CMD ["node","server.js"]
