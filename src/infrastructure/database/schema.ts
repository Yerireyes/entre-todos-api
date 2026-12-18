/**
 * Esquema de la base de datos. Las columnas se escriben en camelCase y Drizzle las mapea a
 * snake_case (`casing: 'snake_case'` en el cliente y en drizzle.config.ts).
 *
 * Reglas del modelo:
 * - Todo dato de negocio cuelga de `family_id` (multi-tenant).
 * - Las tareas se registran a nombre de un `member`, nunca de un `user`: un miembro puede no
 *   tener cuenta y reclamarla después sin mover datos (ver docs/adr/0002).
 * - `task_logs.points_awarded` congela el peso de la tarea al registrarla (ver docs/adr/0003).
 */
import {
  DEFAULT_FAMILY_SETTINGS,
  MEMBER_ROLES,
  PENALTY_ASSIGNMENT_STATUSES,
  PENALTY_RULE_MODES,
  PERIOD_TYPES,
  TASK_LOG_STATUSES,
  type FamilySettings,
} from '../../domain/index.js';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgPolicy,
  pgRole,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const id = () => uuid().primaryKey().defaultRandom();
const timestamptz = () => timestamp({ withTimezone: true });
const createdAt = () => timestamptz().notNull().defaultNow();
const updatedAt = () =>
  timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ─── Row-Level Security (ADR 0006) ───────────────────────────────────────────

/** Rol con el que trabaja la API (migración 0005). Las políticas se le aplican a él. */
export const apiRole = pgRole('entre_todos_app').existing();

/**
 * Rol al que cambia `asSystem` (migración 0008) donde el usuario aún no pertenece a la familia:
 * crearla o aceptar una invitación. Ve todas las filas por su propia política, sin `BYPASSRLS`.
 */
export const systemRole = pgRole('entre_todos_system').existing();

/** Familias en las que el usuario de la petición es miembro activo (migración 0006). */
const myFamilyIds = sql`(select app.my_family_ids())`;

/** El rol de sistema ve y escribe todas las filas de la tabla. */
const systemAccess = () =>
  pgPolicy('sistema', { to: systemRole, using: sql`true`, withCheck: sql`true` });

/**
 * La API solo ve y solo escribe filas de las familias del usuario de la petición: aunque una
 * consulta olvide filtrar por familia, la base de datos no devuelve filas ajenas.
 */
const onlyMyFamilies = (familyId: AnyPgColumn) => [
  pgPolicy('solo_mis_familias', {
    to: apiRole,
    using: sql`${familyId} in ${myFamilyIds}`,
    withCheck: sql`${familyId} in ${myFamilyIds}`,
  }),
  systemAccess(),
];

/** Cambio programado tal como se guarda (`effectiveFrom` en ISO 8601). */
export interface StoredPendingPeriodChange {
  effectiveFrom: string;
  timezone?: string;
  weekStartsOn?: number;
  periodType?: (typeof PERIOD_TYPES)[number];
  targetPoints?: number | null;
}

// ─── Enums ──────────────────────────────────────────────────────────────────

export const memberRole = pgEnum('member_role', MEMBER_ROLES);
export const taskLogStatus = pgEnum('task_log_status', TASK_LOG_STATUSES);
export const periodType = pgEnum('period_type', PERIOD_TYPES);
export const penaltyRuleMode = pgEnum('penalty_rule_mode', PENALTY_RULE_MODES);
export const penaltyAssignmentStatus = pgEnum(
  'penalty_assignment_status',
  PENALTY_ASSIGNMENT_STATUSES,
);

// ─── Identidad (cuentas) ────────────────────────────────────────────────────

export const users = pgTable(
  'users',
  {
    id: id(),
    email: text().notNull(),
    name: text().notNull(),
    /** `null` si la cuenta solo entra con un proveedor externo (Google). */
    passwordHash: text(),
    emailVerifiedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('users_email_lower_key').on(sql`lower(${t.email})`)],
);

export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.provider, t.providerAccountId), index().on(t.userId)],
);

/** Sesiones de refresh token con rotación: cada uso crea una nueva y revoca la anterior. */
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamptz().notNull(),
    revokedAt: timestamptz(),
    replacedById: uuid(),
    userAgent: text(),
    ip: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.userId),
    // Para que el worker encuentre rápido las sesiones vencidas que ya puede borrar.
    index().on(t.expiresAt),
  ],
);

// ─── Familias y miembros ────────────────────────────────────────────────────

export const families = pgTable(
  'families',
  {
    id: id(),
    name: text().notNull(),
    /** Zona horaria IANA: define cuándo empieza y termina cada periodo. */
    timezone: text().notNull(),
    weekStartsOn: smallint().notNull().default(1),
    periodType: periodType().notNull().default('weekly'),
    /** Solo para periodos quincenales: un instante dentro del primer periodo. */
    periodAnchor: timestamptz(),
    /**
     * Inicio de la configuración de periodos actual, si llegó por un cambio de zona, día de
     * inicio o tipo: el primer periodo se recorta para no empezar antes (transición).
     */
    periodsSince: timestamptz(),
    /** Cambio de meta o de periodos programado para el inicio del periodo siguiente. */
    pendingChange: jsonb().$type<StoredPendingPeriodChange>(),
    /** Meta de puntos de toda la familia por periodo; se reparte según la capacidad. */
    targetPoints: integer(),
    settings: jsonb().$type<FamilySettings>().notNull().default(DEFAULT_FAMILY_SETTINGS),
    createdByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('families_week_starts_on_check', sql`${t.weekStartsOn} between 0 and 6`),
    check('families_target_points_check', sql`${t.targetPoints} >= 0`),
    ...onlyMyFamilies(t.id),
  ],
);

export const members = pgTable(
  'members',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    /** `null` = miembro sin cuenta (p. ej. un niño). Se rellena al aceptar una invitación. */
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    displayName: text().notNull(),
    avatarUrl: text(),
    color: text(),
    role: memberRole().notNull().default('adult'),
    /** Capacidad relativa (100 = adulto). Se usa para repartir la meta familiar. */
    capacityPercent: smallint().notNull().default(100),
    /** Meta fija por periodo. `null` = recibe una parte de la meta familiar. */
    targetPoints: integer(),
    /** PIN corto para registrar desde una tablet compartida. */
    pinHash: text(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.familyId),
    unique('members_family_user_key').on(t.familyId, t.userId),
    check('members_capacity_percent_check', sql`${t.capacityPercent} between 0 and 200`),
    check('members_target_points_check', sql`${t.targetPoints} >= 0`),
    ...onlyMyFamilies(t.familyId),
  ],
);

/** Invitación para que una persona reclame un miembro existente con su cuenta. */
export const memberInvites = pgTable(
  'member_invites',
  {
    id: id(),
    memberId: uuid()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamptz().notNull(),
    acceptedAt: timestamptz(),
    acceptedByUserId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdByMemberId: uuid().references(() => members.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.memberId),
    // Sin family_id propio: la familia es la de su miembro (que a su vez pasa por su política).
    pgPolicy('solo_mis_familias', {
      to: apiRole,
      using: sql`exists (select 1 from ${members} where ${members.id} = ${t.memberId} and ${members.familyId} in ${myFamilyIds})`,
      withCheck: sql`exists (select 1 from ${members} where ${members.id} = ${t.memberId} and ${members.familyId} in ${myFamilyIds})`,
    }),
    systemAccess(),
  ],
);

// ─── Catálogo de tareas ─────────────────────────────────────────────────────

export const taskCategories = pgTable(
  'task_categories',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    icon: text(),
    sortOrder: smallint().notNull().default(0),
  },
  (t) => [
    // Como en las tareas: «Jardín» y «jardín» serían la misma categoría en la pantalla.
    uniqueIndex('task_categories_family_name_lower_key').on(t.familyId, sql`lower(${t.name})`),
    ...onlyMyFamilies(t.familyId),
  ],
);

export const tasks = pgTable(
  'tasks',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    categoryId: uuid().references(() => taskCategories.id, { onDelete: 'set null' }),
    name: text().notNull(),
    description: text(),
    /** Peso de la tarea. Editable; los registros pasados conservan el valor de su momento. */
    points: integer().notNull(),
    estimatedMinutes: smallint(),
    /** Viene del catálogo base. */
    isDefault: boolean().notNull().default(false),
    /** Las tareas no se borran (tienen historial): se desactivan. */
    active: boolean().notNull().default(true),
    createdByMemberId: uuid().references(() => members.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.familyId, t.active),
    // Dos tareas con el mismo nombre serían indistinguibles al registrarlas.
    uniqueIndex('tasks_family_name_lower_key').on(t.familyId, sql`lower(${t.name})`),
    check('tasks_points_check', sql`${t.points} between 1 and 100`),
    ...onlyMyFamilies(t.familyId),
  ],
);

// ─── Registro de tareas y puntos ────────────────────────────────────────────

export const taskLogs = pgTable(
  'task_logs',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    taskId: uuid()
      .notNull()
      .references(() => tasks.id),
    /** Quién hizo la tarea. */
    doneByMemberId: uuid()
      .notNull()
      .references(() => members.id),
    /** Quién la registró (puede ser otra persona). */
    loggedByMemberId: uuid()
      .notNull()
      .references(() => members.id),
    /** Peso congelado al momento de registrar. */
    pointsAwarded: integer().notNull(),
    doneAt: timestamptz().notNull(),
    note: text(),
    photoUrl: text(),
    status: taskLogStatus().notNull().default('approved'),
    reviewedByMemberId: uuid().references(() => members.id, { onDelete: 'set null' }),
    reviewedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.familyId, t.doneByMemberId, t.doneAt),
    index().on(t.familyId, t.status),
    // Historial de la familia, paginado por (doneAt, id) del más reciente al más antiguo
    // (Postgres recorre el índice al revés para el orden descendente).
    index('task_logs_family_history_idx').on(t.familyId, t.doneAt, t.id),
    check('task_logs_points_awarded_check', sql`${t.pointsAwarded} >= 0`),
    ...onlyMyFamilies(t.familyId),
  ],
);

/** Correcciones manuales de puntos (bonos o descuentos) hechas por un admin. */
export const pointAdjustments = pgTable(
  'point_adjustments',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid()
      .notNull()
      .references(() => members.id),
    points: integer().notNull(),
    reason: text().notNull(),
    /** Instante que decide en qué periodo cuenta el ajuste. */
    effectiveAt: timestamptz().notNull().defaultNow(),
    createdByMemberId: uuid().references(() => members.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.familyId, t.memberId, t.effectiveAt),
    // Historial de la familia, paginado por (effectiveAt, id) del más reciente al más antiguo.
    index('point_adjustments_family_history_idx').on(t.familyId, t.effectiveAt, t.id),
    check('point_adjustments_points_check', sql`${t.points} <> 0`),
    ...onlyMyFamilies(t.familyId),
  ],
);

// ─── Penitencias ────────────────────────────────────────────────────────────

export const penalties = pgTable(
  'penalties',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text(),
    isDefault: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Se eligen por nombre en las reglas: dos iguales serían indistinguibles.
    uniqueIndex('penalties_family_name_lower_key').on(t.familyId, sql`lower(${t.name})`),
    ...onlyMyFamilies(t.familyId),
  ],
);

export const penaltyRules = pgTable(
  'penalty_rules',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    mode: penaltyRuleMode().notNull(),
    missesRequired: smallint().notNull(),
    windowPeriods: smallint(),
    /** Penitencia fija. `null` = se elige una al azar entre las activas. */
    penaltyId: uuid().references(() => penalties.id, { onDelete: 'set null' }),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index().on(t.familyId),
    check('penalty_rules_misses_required_check', sql`${t.missesRequired} >= 1`),
    check(
      'penalty_rules_window_check',
      sql`${t.mode} <> 'window' or ${t.windowPeriods} >= ${t.missesRequired}`,
    ),
    ...onlyMyFamilies(t.familyId),
  ],
);

/** Resultado de cada miembro al cerrar un periodo. Lo escribe el worker. */
export const periodResults = pgTable(
  'period_results',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid()
      .notNull()
      .references(() => members.id),
    periodStart: timestamptz().notNull(),
    periodEnd: timestamptz().notNull(),
    targetPoints: integer().notNull(),
    earnedPoints: integer().notNull(),
    met: boolean().notNull(),
    evaluatedAt: createdAt(),
  },
  (t) => [
    // Hace idempotente el cierre: si el job se repite, no se duplica nada.
    unique('period_results_member_period_key').on(t.memberId, t.periodStart),
    index().on(t.familyId, t.periodStart),
    ...onlyMyFamilies(t.familyId),
  ],
);

export const penaltyAssignments = pgTable(
  'penalty_assignments',
  {
    id: id(),
    familyId: uuid()
      .notNull()
      .references(() => families.id, { onDelete: 'cascade' }),
    memberId: uuid()
      .notNull()
      .references(() => members.id),
    penaltyId: uuid()
      .notNull()
      .references(() => penalties.id),
    ruleId: uuid().references(() => penaltyRules.id, { onDelete: 'set null' }),
    periodResultId: uuid().references(() => periodResults.id),
    status: penaltyAssignmentStatus().notNull().default('pending'),
    dueAt: timestamptz(),
    resolvedAt: timestamptz(),
    resolvedByMemberId: uuid().references(() => members.id, { onDelete: 'set null' }),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.familyId, t.status),
    index().on(t.memberId),
    unique('penalty_assignments_rule_period_key').on(t.ruleId, t.periodResultId),
    ...onlyMyFamilies(t.familyId),
  ],
);
