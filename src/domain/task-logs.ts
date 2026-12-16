/**
 * Reglas para registrar una tarea hecha y para revisar los registros pendientes.
 * Los permisos base viven en `permissions.ts`; aquí se combinan con el estado de cada caso.
 */
import type { TaskLogStatus } from './enums.js';
import type { PeriodBounds } from './periods.js';
import { canLogTaskFor, canReviewTaskLog, type Actor } from './permissions.js';

export interface TaskLogAttempt {
  /** Quién hizo la tarea, según la petición. */
  doneByMemberId: string;
  /** Ese miembro en la familia; `null` si no es de ella. */
  doneBy: { active: boolean } | null;
  /** La tarea del catálogo; `null` si no es de la familia. */
  task: { active: boolean } | null;
  doneAt: Date;
  /** Periodo en curso de la familia. */
  currentPeriod: PeriodBounds;
}

export type TaskLogViolation =
  | 'cannot_log_for_member'
  | 'member_not_found'
  | 'task_not_found'
  | 'task_inactive'
  | 'log_outside_period';

/**
 * Comprueba un registro antes de guardarlo. Solo se registran tareas del periodo en curso: el
 * anterior ya lo cerró (o está por cerrarlo) el worker, y un registro tardío no contaría.
 */
export function checkTaskLog(actor: Actor, attempt: TaskLogAttempt): TaskLogViolation | null {
  if (!canLogTaskFor(actor, attempt.doneByMemberId)) return 'cannot_log_for_member';
  if (!attempt.doneBy?.active) return 'member_not_found';
  if (!attempt.task) return 'task_not_found';
  if (!attempt.task.active) return 'task_inactive';
  const { start, end } = attempt.currentPeriod;
  if (attempt.doneAt < start || attempt.doneAt >= end) return 'log_outside_period';
  return null;
}

export type TaskLogReviewViolation = 'cannot_review_task_log' | 'task_log_already_reviewed';

/** Solo se revisan registros pendientes, y nunca los propios (`canReviewTaskLog`). */
export function checkTaskLogReview(
  actor: Actor,
  log: { doneByMemberId: string; status: TaskLogStatus },
): TaskLogReviewViolation | null {
  if (!canReviewTaskLog(actor, log.doneByMemberId)) return 'cannot_review_task_log';
  if (log.status !== 'pending') return 'task_log_already_reviewed';
  return null;
}
