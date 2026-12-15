# Entre Todos

Monorepo (pnpm + Turborepo) de una app para repartir las tareas del hogar en familia. Proyecto de portafolio: prioriza arquitectura limpia y escalable sobre atajos.

## Mapa

- `packages/domain`: reglas de negocio puras, sin Node ni frameworks (corre también en el navegador). Toda lógica de metas, periodos, penitencias y permisos va aquí, con tests.
- `packages/contracts`: esquemas Zod de la API. La API valida con `ZodValidationPipe` y documenta con `@ApiOkResponse({ standardSchema })`.
- `packages/db`: `src/schema.ts` es la fuente de verdad. Tras cambiarlo: `pnpm db:generate` y commitear la migración.
- `apps/api`: NestJS 12 ESM. `main.ts` = HTTP, `worker.ts` = colas BullMQ. Módulos en `src/modules/<m>/{application,infrastructure,http}`; los servicios dependen de puertos (clases abstractas), no de Drizzle.
- `apps/web`: React + Vite + TanStack Router (rutas por archivo en `src/routes`; `routeTree.gen.ts` es generado).

## Convenciones

- ESM con `nodenext`: los imports relativos llevan extensión `.js` (excepto en `apps/web`).
- En la API, los tipos usados en constructores decorados se importan como `type` solo si se inyectan por token (`@Inject(TOKEN)`).
- Todo dato de negocio cuelga de `family_id` y apunta a `member_id`, nunca a `user_id` (ver docs/adr/0002).
- Los paquetes se compilan a `dist/`: `pnpm build` antes de usar la API o el seed.
- Textos de la interfaz y mensajes de error en español.

## Verificación

`pnpm build && pnpm typecheck && pnpm test && pnpm lint && pnpm format:check`
