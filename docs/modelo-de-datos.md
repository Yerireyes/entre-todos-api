# Modelo de datos

Fuente de verdad: [`src/infrastructure/database/schema.ts`](../src/infrastructure/database/schema.ts). Las migraciones están en [`drizzle/`](../drizzle).

```mermaid
erDiagram
  users ||--o{ oauth_accounts : ""
  users ||--o{ sessions : ""
  users |o--o{ members : "reclama"
  families ||--o{ members : ""
  families ||--o{ task_categories : ""
  families ||--o{ tasks : ""
  families ||--o{ penalties : ""
  families ||--o{ penalty_rules : ""
  members ||--o{ member_invites : ""
  task_categories |o--o{ tasks : ""
  tasks ||--o{ task_logs : ""
  members ||--o{ task_logs : "hizo"
  members ||--o{ task_logs : "registró"
  members ||--o{ point_adjustments : ""
  members ||--o{ period_results : ""
  period_results ||--o{ penalty_assignments : ""
  penalty_rules |o--o{ penalty_assignments : ""
  penalties ||--o{ penalty_assignments : ""

  families {
    uuid id
    text timezone
    smallint week_starts_on
    period_type period_type
    int target_points "meta familiar por periodo"
    jsonb settings
    timestamptz periods_since "inicio de la configuración actual"
    jsonb pending_change "cambio programado"
  }
  members {
    uuid id
    uuid user_id "NULL = sin cuenta"
    member_role role
    smallint capacity_percent "100 adulto · 40 niño"
    int target_points "NULL = parte de la meta familiar"
  }
  tasks {
    uuid id
    int points "peso editable"
    bool active
  }
  task_logs {
    uuid done_by_member_id
    uuid logged_by_member_id
    int points_awarded "peso congelado"
    timestamptz done_at
    task_log_status status
  }
  penalty_rules {
    penalty_rule_mode mode "consecutive | window"
    smallint misses_required
    smallint window_periods
    uuid penalty_id "NULL = al azar"
  }
  period_results {
    timestamptz period_start
    int target_points
    int earned_points
    bool met
  }
```

## Flujo de un periodo

1. Durante el periodo, cada miembro (o un adulto en su nombre) registra tareas en `task_logs`. Los puntos quedan congelados en `points_awarded`.
2. Cada hora, el worker busca las familias cuyo periodo terminó (en **su** zona horaria).
3. Calcula la meta de cada miembro: su meta fija o su parte de la meta familiar según `capacity_percent`.
4. Suma los puntos aprobados y los ajustes, y guarda `period_results` (una fila por miembro y periodo; idempotente).
5. Para cada miembro que no cumplió, evalúa las `penalty_rules` con su historial y crea `penalty_assignments`.

La lógica pura de los pasos 3 a 5 está en [`src/domain`](../src/domain) y tiene tests.

## Cambios de meta y de periodos

El periodo en curso termina siempre con las reglas con las que empezó. Un cambio de meta, zona horaria, día de inicio o tipo de periodo (semanal ↔ quincenal) se guarda en `families.pending_change`, con `effectiveFrom` = fin del periodo en curso al guardarlo. Hasta entonces la API lo muestra como `pendingChange` y se puede reemplazar o anular.

- Desde `effectiveFrom`, el progreso y los registros ya usan la configuración nueva.
- El worker cierra primero el periodo que acaba de terminar, con sus reglas, y después aplica el cambio: copia los valores a sus columnas y, si cambió la estructura, pone `period_anchor` y `periods_since` en `effectiveFrom`. Mientras no lo aplica, la API no acepta otro cambio de periodos (`409 period_change_in_progress`).
- Si cambia la zona o el día de inicio, el primer periodo nuevo puede empezar antes de `effectiveFrom`: se recorta (periodo de transición) y su meta se reduce en proporción a su duración. De semanal a quincenal con el mismo día de inicio no hay transición.

La lógica está en [`src/domain/family-periods.ts`](../src/domain/family-periods.ts).
