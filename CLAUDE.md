# Entre Todos · API

Backend (NestJS 12, ESM) de una app para repartir las tareas del hogar en familia. El frontend vive en otro repositorio (`entre-todos-web`) y consume `openapi.json`. Proyecto de portafolio: prioriza arquitectura limpia y escalable sobre atajos.

## Mapa

- `src/domain`: reglas de negocio puras (metas, periodos, penitencias, permisos, catálogo base), con tests. Un lint prohíbe importar NestJS, Drizzle, BullMQ o Node aquí.
- `src/contracts`: esquemas Zod de la API. Se validan declarándolos en el decorador (`@Body({ schema })`, pipe global de Standard Schema) y se documentan con `@ApiOkResponse({ standardSchema })` y `@ApiErrorResponse()`; así entran solos en `openapi.json`.
- `src/infrastructure/database/schema.ts` es la fuente de verdad de la BD. Tras cambiarlo: `pnpm db:generate` y commitear la migración.
- `src/modules/<m>/{application,infrastructure,http}`: los servicios dependen de puertos (clases abstractas), no de Drizzle.
- `main.ts` = HTTP, `worker.ts` = colas BullMQ. Mismo código, dos procesos.
- `src/modules/auth`: un guard global exige access token en toda la API. Las rutas abiertas llevan `@Public()`; el usuario se obtiene con `@CurrentUser()` (docs/adr/0008).
- `test/e2e`: tests contra Postgres y Redis reales (`pnpm infra:up && pnpm db:migrate && pnpm test:e2e`).

## Convenciones

- ESM con `nodenext`: los imports relativos llevan extensión `.js`.
- En constructores decorados, los tipos solo se importan como `type` si se inyectan por token (`@Inject(TOKEN)`).
- Todo dato de negocio cuelga de `family_id` y apunta a `member_id`, nunca a `user_id` (docs/adr/0002).
- Si cambia una ruta o un esquema de respuesta: `pnpm openapi:export` y commitear `openapi.json` (la CI lo comprueba).
- Textos y mensajes de error en español.

## Verificación

`pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm build`, y `pnpm test:e2e` si cambia algo que toca BD, Redis o HTTP.
