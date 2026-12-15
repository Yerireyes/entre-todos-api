# ADR 0006 · PostgreSQL multi-tenant por `family_id`

- **Estado:** aceptada (RLS pendiente)
- **Fecha:** 2026-12-14

## Contexto

Todas las familias comparten la misma base de datos. Una familia nunca debe ver datos de otra.

## Decisión

- Cada tabla de negocio tiene `family_id` y sus índices empiezan por `family_id`.
- La API resuelve el miembro y la familia del usuario en cada petición (guard) y filtra siempre por `family_id`.
- **Siguiente paso:** activar Row-Level Security de PostgreSQL como segunda barrera (`SET LOCAL app.family_id` por transacción y políticas `USING (family_id = current_setting('app.family_id')::uuid)`). Así, aunque un desarrollador olvide un filtro, la base de datos no devuelve filas ajenas.

## Consecuencias

- ✅ Un solo esquema, migraciones simples y consultas eficientes por familia.
- ✅ Si algún día una familia grande lo necesita, el modelo admite particionar por `family_id`.
- ⚠️ Hasta tener RLS, el aislamiento depende de que el código filtre bien; los tests de integración deben cubrirlo.
