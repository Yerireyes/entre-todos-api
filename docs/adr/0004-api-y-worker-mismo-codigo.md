# ADR 0004 · API y worker: mismo código, procesos separados

- **Estado:** aceptada
- **Fecha:** 2026-12-14

## Contexto

Cerrar periodos, asignar penitencias y enviar notificaciones son trabajos en segundo plano. Deben ejecutarse a la hora local de cada familia, reintentarse si fallan y no bloquear las peticiones de los usuarios. El cron de una plataforma serverless no cubre bien reintentos, concurrencia ni zonas horarias.

## Decisión

- Colas con **BullMQ sobre Redis**.
- La aplicación tiene dos puntos de entrada: `main.ts` (servidor HTTP) y `worker.ts` (consumidores de colas y programadores, sin HTTP).
- Se construye **una sola imagen Docker**; la plataforma la arranca dos veces con distinto comando.
- El cierre de periodos se programa cada hora (`upsertJobScheduler`, idempotente). Cada ejecución calcula, en la zona horaria de cada familia, qué periodo acaba de terminar.
- La idempotencia la garantiza la base de datos: `UNIQUE(member_id, period_start)` en `period_results` e `INSERT … ON CONFLICT DO NOTHING`.

## Consecuencias

- ✅ API y worker escalan por separado (más réplicas de worker si las colas crecen).
- ✅ Comparten módulos, tipos y lógica de negocio sin publicar paquetes.
- ✅ Un job repetido o dos workers simultáneos no duplican resultados ni penitencias.
- ⚠️ Con muchas familias, el job debería repartir el trabajo en un job por familia (marcado como TODO en el repositorio de periodos).
