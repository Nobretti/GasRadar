# Build from the repo root:  docker build -f server/Dockerfile .
# Railway: set the service variable RAILWAY_DOCKERFILE_PATH=server/Dockerfile (root directory = repo root).
FROM node:24-alpine
WORKDIR /repo
COPY shared ./shared
COPY server/package.json ./server/
WORKDIR /repo/server
# @gasradar/shared is types-only (erased at runtime), so it is not installed here.
RUN npm pkg delete "dependencies.@gasradar/shared" && npm install --omit=dev --no-audit --no-fund
COPY server/src ./src
# No tsconfig.json: it is only for type-checking in development; tsx runs the sources without it.
ENV NODE_ENV=production
# Railway injects PORT; 3100 is the local default.
ENV PORT=3100
EXPOSE 3100
# node directly (not npx / sh -c) so SIGTERM reaches the app for a clean shutdown.
# Migrations run inside src/index.ts at startup.
CMD ["node", "--import", "tsx", "src/index.ts"]
