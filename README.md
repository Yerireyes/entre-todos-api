<h1 align="center">Entre Todos · API</h1>

<p align="center">
  Backend de <b>Entre Todos</b>: las tareas de la casa, repartidas de forma justa.<br />
  Cada tarea tiene un peso, cada miembro una meta según su capacidad, y quien no cumple… tiene penitencia.
</p>

<p align="center">
  Frontend: <a href="https://github.com/Yerireyes/entre-todos-web">entre-todos-web</a>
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
  subgraph Clientes["Clientes (otros repositorios)"]
    web["entre-todos-web<br/>React PWA"]
    mobile["entre-todos-mobile<br/>Expo (fase 3)"]
  end
  subgraph Backend["entre-todos-api · una imagen, dos procesos"]
    api["API HTTP<br/>NestJS + Fastify"]
    worker["Worker<br/>BullMQ"]
  end
  contract[["openapi.json<br/>contrato"]]
  web -- "REST /api/v1" --> api
  mobile -- "REST /api/v1" --> api
  api -. genera .-> contract
  contract -. tipos .-> web
  api --> pg[(PostgreSQL)]
  worker --> pg
  api -- encola --> redis[(Redis)]
  redis -- jobs --> worker
```

- **Monolito modular**: módulos de negocio aislados, con la lógica de dominio separada del framework ([ADR 0001](docs/adr/0001-monolito-modular.md)).
- **API y worker** comparten código y escalan por separado ([ADR 0004](docs/adr/0004-api-y-worker-mismo-codigo.md)).
- **Contrato OpenAPI** generado desde esquemas Zod; los clientes generan sus tipos a partir de él ([ADR 0007](docs/adr/0007-repositorios-separados-y-contrato-openapi.md)).
- **Autenticación** con access token corto y refresh token rotativo en cookie `httpOnly`, con detección de reutilización ([ADR 0008](docs/adr/0008-autenticacion-con-tokens-rotativos.md)), y login con Google ([ADR 0011](docs/adr/0011-login-con-google.md)).
- Modelo de datos y decisiones: [docs/modelo-de-datos.md](docs/modelo-de-datos.md) · [docs/adr](docs/adr).

## Stack

| Capa                      | Tecnología                                                                  |
| ------------------------- | --------------------------------------------------------------------------- |
| API                       | NestJS 12 (Fastify) · Zod 4 · OpenAPI · pino                                |
| Trabajos en segundo plano | BullMQ 6 · Redis                                                            |
| Base de datos             | PostgreSQL 18 · Drizzle ORM (migraciones SQL versionadas)                   |
| Calidad                   | TypeScript 6 estricto · Vitest · oxlint · Prettier · GitHub Actions         |
| Despliegue                | Docker (imagen única) · Railway · Neon · Redis Cloud (`docs/despliegue.md`) |

## Estructura

```
src/
├─ domain/          # reglas de negocio puras: metas, periodos, penitencias, permisos, catálogo
├─ contracts/       # esquemas Zod de la API → openapi.json
├─ application/     # piezas compartidas de la capa de aplicación (errores de negocio)
├─ modules/         # módulos de negocio: application/ · infrastructure/ · http/
├─ infrastructure/  # base de datos, colas, logging, HTTP
├─ main.ts          # proceso HTTP
└─ worker.ts        # proceso de colas
drizzle/            # migraciones SQL
scripts/seed.ts     # datos de ejemplo
docs/               # modelo de datos y ADRs
```

## Puesta en marcha

Requisitos: **Node 24+**, **Docker** y **pnpm** (`corepack enable` lo instala con la versión fijada en `package.json`).

```bash
cp .env.example .env
pnpm install
pnpm infra:up        # Postgres + Redis
pnpm db:migrate
pnpm db:seed         # "Familia Demo" con 4 miembros y registros de ejemplo
pnpm dev             # API :3000 + worker, recargando al guardar
```

- Salud: http://localhost:3000/api/v1/health
- Documentación interactiva: http://localhost:3000/api/docs

## Scripts

| Comando                                      | Qué hace                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm dev`                                   | API y worker en modo watch                                              |
| `pnpm build` / `typecheck` / `test` / `lint` | Calidad del código                                                      |
| `pnpm test:e2e`                              | Tests de punta a punta contra Postgres y Redis (`pnpm infra:up` antes)  |
| `pnpm openapi:export`                        | Actualiza `openapi.json` (hazlo y commitéalo al cambiar la API)         |
| `pnpm openapi:check`                         | Falla si `openapi.json` no está al día (lo usa la CI)                   |
| `pnpm db:generate`                           | Crea una migración a partir de cambios en el esquema                    |
| `pnpm db:migrate` / `db:seed` / `db:studio`  | Aplicar migraciones, cargar datos de ejemplo, explorar la base de datos |

## Contribuir y versiones

Ramas por historia, PRs con squash y versiones automáticas con release-please: ver [CONTRIBUTING.md](CONTRIBUTING.md). Cada [release](https://github.com/Yerireyes/entre-todos-api/releases) adjunta su `openapi.json`.

## Hoja de ruta

- [x] Arquitectura, CI, Docker y documentación (ADRs)
- [x] Modelo de datos completo y migración inicial
- [x] Dominio: metas por capacidad, periodos por zona horaria, reglas de penitencia y permisos
- [x] Worker: cierre de periodos y asignación de penitencias (idempotente) y limpieza diaria de sesiones vencidas
- [x] Contrato OpenAPI para los clientes
- [x] Versionado semántico automático y contrato adjunto a cada release
- [x] Autenticación con correo y contraseña: argon2id, JWT de 15 min y refresh tokens rotativos
- [x] Límite de intentos: logins fallidos por correo e IP y por IP, y registros por IP (429 con `Retry-After`)
- [x] Login con Google: crea la cuenta o la enlaza con la que tiene su correo (ADR 0011)
- [ ] Verificación de correo · recuperar contraseña
- [x] Familias: crear una familia con el catálogo base y ver sus miembros
- [x] Miembros: altas sin cuenta, edición y bajas, con al menos un admin siempre
- [x] Invitaciones para que un miembro reclame su perfil con su cuenta, sin perder su historial
- [x] Catálogo de cada familia: ver, crear tareas propias, editar puntos y desactivar
- [x] Registro de tareas (propias y de otros), aprobación de las de niños y progreso del periodo
- [x] Penitencias asignadas: verlas y darlas por cumplidas o perdonarlas
- [x] Historial de periodos cerrados: metas, puntos y penitencias de cada miembro
- [x] Ajustes de puntos: bonos y descuentos de un admin, con su motivo
- [x] Editar la familia: nombre y ajustes al momento; meta y periodos desde el próximo periodo
- [x] Categorías del catálogo: crear, renombrar, ordenar y quitar las que no tienen tareas
- [x] Catálogo de penitencias y reglas que las asignan: crear, editar y desactivar
- [x] Row-Level Security: la base de datos aísla cada familia aunque una consulta olvide filtrar (ADR 0006)
- [x] Despliegue en producción con release automático (ADR 0010)
- [ ] Notificaciones push
