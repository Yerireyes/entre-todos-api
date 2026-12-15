/**
 * Valores enumerados compartidos por la base de datos (pgEnum), la API y los clientes.
 * Son la única fuente de verdad: si cambias uno, genera una migración nueva.
 */

export const MEMBER_ROLES = ['admin', 'adult', 'child'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const TASK_LOG_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type TaskLogStatus = (typeof TASK_LOG_STATUSES)[number];

export const PERIOD_TYPES = ['weekly', 'biweekly', 'monthly'] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];

export const PENALTY_RULE_MODES = ['consecutive', 'window'] as const;
export type PenaltyRuleMode = (typeof PENALTY_RULE_MODES)[number];

export const PENALTY_ASSIGNMENT_STATUSES = ['pending', 'done', 'forgiven'] as const;
export type PenaltyAssignmentStatus = (typeof PENALTY_ASSIGNMENT_STATUSES)[number];
