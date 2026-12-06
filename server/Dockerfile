# Self-contained: the build context is this server/ folder.
#   Local:   docker build -t gasradar-server ./server      (docker compose does this)
#   Railway: service Root Directory = server  (Railway then finds this Dockerfile by itself)
# The server imports @gasradar/shared only with `import type` (erased at runtime), so shared/ is
# not needed in the image. Keep it that way: a runtime import from shared would fail at startup.
FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm pkg delete "dependencies.@gasradar/shared" && npm install --omit=dev --no-audit --no-fund
COPY src ./src
ENV NODE_ENV=production
# Railway injects PORT; 3100 is the local default.
ENV PORT=3100
EXPOSE 3100
# node directly (not npx / sh -c) so SIGTERM reaches the app for a clean shutdown.
# Migrations run inside src/index.ts at startup.
CMD ["node", "--import", "tsx", "src/index.ts"]
