<p align="center">
  <img src="apps/web/public/icon.svg" width="96" alt="Entre Todos" />
</p>

<h1 align="center">Entre Todos</h1>

<p align="center">
  Las tareas de la casa, repartidas de forma justa.<br />
  Cada tarea tiene un peso, cada miembro una meta según su capacidad, y quien no cumple… tiene penitencia.
</p>

---

## ¿Qué resuelve?

En una familia, no todas las tareas cuestan lo mismo (barrer la sala ≠ lavar los platos del almuerzo) ni todos pueden aportar lo mismo (un adulto ≠ un niño de 6 años). Entre Todos:

- **Pondera cada tarea** con puntos editables. Incluye un catálogo base de 24 tareas y admite tareas propias.
- **Reparte la meta familiar** de cada periodo según la capacidad de cada miembro.
- **Registra quién hizo qué**, también en nombre de quien no tiene celular. Los registros de niños pueden requerir aprobación.
- **Admite miembros sin cuenta** que más adelante reclaman su perfil con una invitación, sin perder su historial.
- **Asigna penitencias automáticamente** al cerrar cada periodo, según reglas configurables (p. ej. "2 semanas seguidas sin cumplir" o "3 de las últimas 4").

## Arquitectura

```mermaid
flowchart LR
  subgraph Clientes
    web["Web PWA<br/>React + Vite"]
    mobile["Móvil<br/>Expo (fase 3)"]
  end
  subgraph Backend["apps/api · una imagen, dos procesos"]
    api["API HTTP<br/>NestJS + Fastify"]
    worker["Worker<br/>BullMQ"]
  end
  web -- "REST /api/v1" --> api
  mobile -- "REST /api/v1" --> api
  api --> pg[(PostgreSQL)]
  worker --> pg
  api -- encola --> redis[(Redis)]
  redis -- jobs --> worker
```

- **Monolito modular**: módulos de negocio aislados, con la lógica de dominio separada del framework ([ADR 0001](docs/adr/0001-monolito-modular.md)).
- **API y worker** comparten código y escalan por separado ([ADR 0004](docs/adr/0004-api-y-worker-mismo-codigo.md)).
- **Contratos compartidos**: esquemas Zod que validan en la API, documentan la API (OpenAPI) y tipan los clientes ([ADR 0005](docs/adr/0005-monorepo-typescript.md)).
- Modelo de datos y decisiones: [docs/modelo-de-datos.md](docs/modelo-de-datos.md) · [docs/adr](docs/adr).

## Stack

| Capa                      | Tecnología                                                          |
| ------------------------- | ------------------------------------------------------------------- |
| Monorepo                  | pnpm workspaces · Turborepo                                         |
| API                       | NestJS 12 (Fastify) · Zod 4 · OpenAPI · pino                        |
| Trabajos en segundo plano | BullMQ 6 · Redis                                                    |
| Base de datos             | PostgreSQL 18 · Drizzle ORM (migraciones SQL versionadas)           |
| Web                       | React 19 · Vite 8 · TanStack Router y Query · Tailwind CSS 4 · PWA  |
| Calidad                   | TypeScript 6 estricto · Vitest · oxlint · Prettier · GitHub Actions |
| Despliegue                | Docker (imagen única para API y worker)                             |

## Estructura

```
entre-todos/
├─ apps/
│  ├─ api/          # NestJS: main.ts (HTTP) y worker.ts (colas)
│  └─ web/          # PWA React
├─ packages/
│  ├─ domain/       # reglas de negocio puras + catálogo base (con tests)
│  ├─ contracts/    # esquemas Zod de la API
│  └─ db/           # esquema Drizzle, migraciones, seed
├─ docs/            # modelo de datos y ADRs
└─ docker-compose.yml
```

## Puesta en marcha

Requisitos: **Node 24+**, **Docker** y **pnpm** (`corepack enable` lo instala con la versión fijada en `package.json`).

```bash
cp .env.example .env
pnpm install
pnpm infra:up        # Postgres + Redis
pnpm build           # compila los paquetes compartidos
pnpm db:migrate
pnpm db:seed         # "Familia Demo" con 4 miembros y registros de ejemplo
pnpm dev             # web :5173 · API :3000 · worker
```

- Web: http://localhost:5173
- API: http://localhost:3000/api/v1/health
- Documentación de la API: http://localhost:3000/api/docs

## Scripts

| Comando                                      | Qué hace                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm dev`                                   | Levanta web, API, worker y los paquetes en modo watch                   |
| `pnpm build` / `typecheck` / `test` / `lint` | Calidad en todo el monorepo (con caché de Turborepo)                    |
| `pnpm db:generate`                           | Crea una migración a partir de cambios en `packages/db/src/schema.ts`   |
| `pnpm db:migrate` / `db:seed` / `db:studio`  | Aplicar migraciones, cargar datos de ejemplo, explorar la base de datos |

## Hoja de ruta

- [x] Monorepo, CI, Docker y documentación de arquitectura
- [x] Modelo de datos completo y migración inicial
- [x] Dominio: metas por capacidad, periodos por zona horaria, reglas de penitencia y permisos
- [x] Worker: cierre de periodos y asignación de penitencias (idempotente)
- [ ] Autenticación (correo/contraseña y Google, con refresh tokens rotativos)
- [ ] Familias, miembros e invitaciones
- [ ] Catálogo de tareas y registro de tareas (propias y de otros)
- [ ] Tablero semanal, historial y penitencias en la web
- [ ] Modo tablet familiar con PIN
- [ ] Notificaciones push · Row-Level Security · app móvil (Expo)
