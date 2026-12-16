# ADR 0006 · PostgreSQL multi-tenant por `family_id`

- **Estado:** aceptada (Row-Level Security activa desde la v0.11.0)
- **Fecha:** 2026-12-14 (actualizada el 2026-12-16)

## Contexto

Todas las familias comparten la misma base de datos. Una familia nunca debe ver datos de otra.

## Decisión

- Cada tabla de negocio tiene `family_id` y sus índices empiezan por `family_id`.
- La API resuelve el miembro y la familia del usuario en cada petición y filtra siempre por `family_id`.
- **Segunda barrera: Row-Level Security.** Aunque una consulta olvide filtrar, la base de datos no devuelve ni acepta filas de otras familias:
  - La API se conecta con su propio usuario, `entre_todos_app` (sin `BYPASSRLS`, no es dueño de las tablas; el paso de migraciones le pone la contraseña de `API_DATABASE_URL`). Una consulta sin contexto no ve ninguna familia, y la API no arranca si su usuario se salta RLS (superusuario, `BYPASSRLS` o dueño de las tablas). Al principio adoptaba el rol con un parámetro al abrir cada conexión; se cambió al desplegar (ADR 0010) porque los poolers gestionados no garantizan ese parámetro y el dueño de Neon tiene `BYPASSRLS`.
  - Cada petición autenticada corre en una transacción con `set_config('app.user_id', …, true)`. Un interceptor global la abre y el `Database` que reciben los repositorios manda cada consulta a ella; sus propias transacciones pasan a ser savepoints.
  - Las 11 tablas de familia tienen la política `solo_mis_familias` (declarada en `schema.ts`): se ven y se escriben solo las filas de familias en las que `app.user_id` es miembro activo. Lo calcula `app.my_family_ids()`, una función `SECURITY DEFINER` para que la política de `members` no se llame a sí misma. `member_invites` no tiene `family_id` y usa la familia de su miembro.
  - El contexto es el **usuario** y no la familia, como se planteó al principio: así «mis familias» funciona sin excepciones, no hace falta conocer la familia antes de consultar y un miembro dado de baja deja de ver la familia también en la base de datos.
  - `asSystem(db, fn)` cambia al rol `entre_todos_system`, que ve todas las filas por su propia política `sistema` (sin `BYPASSRLS`). La API puede adoptarlo con `SET ROLE` pero no hereda sus permisos. Solo se usa donde el usuario aún no pertenece a la familia: crearla (todavía no tiene fundador) y ver o aceptar una invitación por su token (el token es la credencial).
  - El worker, las migraciones y el seed trabajan como dueño de las tablas: cierran periodos de todas las familias.

## Consecuencias

- ✅ Un solo esquema, migraciones simples y consultas eficientes por familia.
- ✅ Si algún día una familia grande lo necesita, el modelo admite particionar por `family_id`.
- ✅ Un filtro olvidado ya no expone datos de otra familia; los tests e2e lo comprueban tabla por tabla, también que no se pueda escribir en una familia ajena.
- ⚠️ Cada petición autenticada ocupa una conexión del pool mientras dura, y si falla se deshace entera.
- ⚠️ Cada uso de `asSystem` se salta la barrera: debe justificarse en un comentario y revisarse con cuidado.
- ⚠️ Una tabla de familia nueva necesita su política en `schema.ts`; sin ella, la API no ve sus filas (falla cerrada, no abierta).
