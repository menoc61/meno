FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY public ./public
COPY landing ./landing
COPY scripts ./scripts
COPY index.html vite.config.ts tsconfig.json ./
RUN npm run build
FROM nginxinc/nginx-unprivileged:alpine
COPY deployment/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
