# syntax=docker/dockerfile:1

# ---- Build stage: compile the Vue app into static files ----
FROM node:22.23.5-alpine3.25 AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ---- Runtime stage: nginx serving the static files, as a non-root user ----
FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24-slim

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.inc /etc/nginx/security-headers.inc
COPY --from=build /app/dist /usr/share/nginx/html

# uid 101 is the "nginx" user of the base image
USER 101
EXPOSE 8080
