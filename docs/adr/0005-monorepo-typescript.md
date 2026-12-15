# ADR 0005 · Monorepo TypeScript con paquetes compilados

- **Estado:** reemplazada por [ADR 0007](0007-repositorios-separados-y-contrato-openapi.md)
- **Fecha:** 2026-12-14

## Contexto

Habrá varios clientes (web PWA, luego móvil con Expo) y un backend. Las reglas de negocio (metas, periodos, penitencias, permisos) y los contratos de la API deben ser idénticos en todos.

## Decisión

- **pnpm workspaces + Turborepo**: `apps/*` (api, web, mobile) y `packages/*` (domain, contracts, db).
- `packages/domain`: lógica pura, sin dependencias de Node ni de frameworks; corre en servidor y navegador.
- `packages/contracts`: esquemas **Zod** de peticiones y respuestas. La API valida con ellos y genera su documentación OpenAPI con ellos (`standardSchema`); los clientes los usan para formularios y tipos.
- `packages/db`: esquema Drizzle, migraciones SQL versionadas, cliente y seed.
- Los paquetes se **compilan a `dist/`** (ESM con `.d.ts`). Turborepo ordena los builds (`dependsOn: ["^build"]`) y los guarda en caché.
- TypeScript 6 en todo el repo. NestJS todavía necesita `emitDecoratorMetadata`, que el compilador nativo de TS 7 no soporta.

## Consecuencias

- ✅ Un cambio en un contrato rompe el build de cualquier cliente que lo use mal.
- ✅ Los paquetes compilados funcionan igual en Node, Vite, Docker y, más adelante, en Metro (Expo).
- ⚠️ En desarrollo, los paquetes corren `tsc --watch` (lo lanza `pnpm dev`).
