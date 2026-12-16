# syntax=docker/dockerfile:1
# Imagen única para la API y el worker.
#   docker build -t entre-todos-api .
# API:          docker run entre-todos-api
# Worker:       docker run entre-todos-api node dist/worker.js
# Migraciones:  docker run entre-todos-api node dist/infrastructure/database/migrate.js
#               (con API_DATABASE_URL, también deja listo el usuario restringido de la API)
# Despliegue en Railway: docs/despliegue.md

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS prod-deps
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile --prod

FROM base AS build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node drizzle ./drizzle
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
