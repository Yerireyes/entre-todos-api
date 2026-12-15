# Entre Todos · API

Backend (NestJS 12, ESM) de una app para repartir las tareas del hogar en familia. El frontend vive en otro repositorio (`entre-todos-web`) y consume `openapi.json`. Proyecto de portafolio: prioriza arquitectura limpia y escalable sobre atajos.

## Mapa

- `src/domain`: reglas de negocio puras (metas, periodos, penitencias, permisos, catálogo base), con tests. Un lint prohíbe importar NestJS, Drizzle, BullMQ o Node aquí.
- `src/contracts`: esquemas Zod de la API. Se valida con `ZodValidationPipe` y se documenta con `@ApiOkResponse({ standardSchema })`.
- `src/infrastructure/database/schema.ts` es la fuente de verdad de la BD. Tras cambiarlo: `pnpm db:generate` y commitear la migración.
- `src/modules/<m>/{application,infrastructure,http}`: los servicios dependen de puertos (clases abstractas), no de Drizzle.
- `main.ts` = HTTP, `worker.ts` = colas BullMQ. Mismo código, dos procesos.

## Convenciones

- ESM con `nodenext`: los imports relativos llevan extensión `.js`.
- En constructores decorados, los tipos solo se importan como `type` si se inyectan por token (`@Inject(TOKEN)`).
- Todo dato de negocio cuelga de `family_id` y apunta a `member_id`, nunca a `user_id` (docs/adr/0002).
- Si cambia una ruta o un esquema de respuesta: `pnpm openapi:export` y commitear `openapi.json` (la CI lo comprueba).
- Textos y mensajes de error en español.

## Verificación

`pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm build`
