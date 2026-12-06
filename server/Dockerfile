# Build from the repo root:  docker build -f server/Dockerfile .
FROM node:20-alpine
WORKDIR /repo
COPY shared ./shared
COPY server/package.json ./server/
WORKDIR /repo/server
# @gasradar/shared is types-only (erased at runtime), so it is not installed here.
RUN npm pkg delete "dependencies.@gasradar/shared" && npm install --omit=dev --no-audit --no-fund
COPY server/src ./src
COPY server/tsconfig.json ./
ENV PORT=3100
EXPOSE 3100
CMD ["sh", "-c", "npx tsx src/db/migrate.ts && npx tsx src/index.ts"]
