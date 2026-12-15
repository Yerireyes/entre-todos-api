# syntax=docker/dockerfile:1
# Imagen única para la API y el worker. Construir desde la raíz del monorepo:
#   docker build -f apps/api/Dockerfile -t entre-todos-api .
# API:          docker run entre-todos-api
# Worker:       docker run entre-todos-api node dist/worker.js
# Migraciones:  docker run entre-todos-api node node_modules/@entre-todos/db/dist/migrate.js

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@entre-todos/api...
RUN pnpm --filter=@entre-todos/api deploy --prod /out

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out .
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
