# ADR 0001 · Monolito modular en lugar de microservicios

- **Estado:** aceptada
- **Fecha:** 2026-12-14

## Contexto

Entre Todos debe poder crecer (más familias, app móvil, notificaciones, nuevos módulos) sin reescribirse. La opción "más escalable" que suele proponerse son los microservicios.

## Decisión

Una sola aplicación backend (este repositorio) organizada en **módulos de negocio aislados** (`families`, `members`, `tasks`, `task-logs`, `periods`, `penalties`, …). Cada módulo tiene sus capas:

```
modules/<módulo>/
├─ application/     # casos de uso y puertos (interfaces de repositorio)
├─ infrastructure/  # adaptadores: Drizzle, BullMQ, proveedores externos
└─ http/            # controladores REST (cuando el módulo expone API)
```

Las reglas de negocio puras viven fuera del framework, en `src/domain` (un lint prohíbe que importen NestJS, Drizzle, BullMQ o Node).

## Consecuencias

- ✅ Un solo despliegue, una sola base de datos, transacciones normales y depuración sencilla.
- ✅ Los límites entre módulos son explícitos: un módulo se puede extraer a un servicio aparte cuando haya una razón medible (carga, equipo, ritmo de despliegue distinto).
- ✅ Lo que sí necesita escalar por separado ya lo hace: el worker es otro proceso (ver ADR 0004).
- ⚠️ Hay que vigilar que un módulo no acceda a las tablas de otro saltándose su servicio.
- ❌ Descartado: microservicios desde el día 1. Para este tamaño suman latencia de red, consistencia eventual y coste operativo sin un beneficio real.
