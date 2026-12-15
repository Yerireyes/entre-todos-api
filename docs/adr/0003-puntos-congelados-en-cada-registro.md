# ADR 0003 · Congelar los puntos en cada registro

- **Estado:** aceptada
- **Fecha:** 2026-12-14

## Contexto

Los pesos de las tareas son editables en cualquier momento. Si los puntos se calcularan uniendo `task_logs` con el valor actual de `tasks.points`, cambiar un peso hoy reescribiría las semanas pasadas, y con ellas metas ya evaluadas y penitencias ya asignadas.

## Decisión

`task_logs.points_awarded` guarda el peso de la tarea **en el momento de registrarla**. Las sumas de puntos usan siempre esa columna. Las correcciones manuales van en `point_adjustments`, con motivo y autor, en lugar de editar registros.

## Consecuencias

- ✅ El historial es inmutable y auditable; los resultados de periodos cerrados no cambian.
- ✅ Las sumas por periodo no necesitan JOIN con `tasks`, lo que las hace más baratas.
- ⚠️ Si una familia quiere "recalcular con los pesos nuevos", tendrá que ser una acción explícita.
