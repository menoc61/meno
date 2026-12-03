FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY web ./web
COPY scripts ./scripts
COPY vite.config.ts tsconfig.json ./
ARG MENO_SAAS_ENABLED=false
ENV MENO_SAAS_ENABLED=$MENO_SAAS_ENABLED
RUN npm run build
FROM nginxinc/nginx-unprivileged:alpine
COPY deployment/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
