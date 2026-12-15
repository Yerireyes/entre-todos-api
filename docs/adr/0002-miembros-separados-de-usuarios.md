# ADR 0002 · Separar `users` (cuentas) de `members` (personas en una familia)

- **Estado:** aceptada
- **Fecha:** 2026-12-14

## Contexto

- No todos los miembros de una familia tienen cuenta (un niño de 6 años, un abuelo sin celular).
- Alguien sin cuenta puede crearla más adelante y **no debe perder su historial**.
- Una persona puede pertenecer a más de una familia (p. ej. padres separados).

## Decisión

- `users` representa la identidad (correo, contraseña, Google).
- `members` representa a una persona **dentro de una familia**, con `user_id` opcional.
- Todo dato de negocio (`task_logs`, `period_results`, `penalty_assignments`, …) apunta a `member_id`, nunca a `user_id`.
- Para reclamar un miembro existente, un admin genera una invitación (`member_invites`, token de un solo uso con caducidad). Al aceptarla, solo se rellena `members.user_id`.
- Cada registro guarda quién hizo la tarea (`done_by_member_id`) y quién la registró (`logged_by_member_id`).

## Consecuencias

- ✅ Reclamar una cuenta es un `UPDATE` de una fila: cero migración de datos.
- ✅ Multi-familia gratis: un usuario tiene un `member` por familia (`UNIQUE(family_id, user_id)`).
- ✅ Queda trazado quién registró cada tarea por otra persona.
- ⚠️ La autorización siempre se resuelve como "usuario → miembro de _esta_ familia → rol".
