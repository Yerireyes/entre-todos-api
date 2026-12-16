/** Errores de negocio de los registros. El filtro global los traduce y conserva su `code`. */
import {
  BusinessError,
  MemberNotFoundError,
  TaskNotFoundError,
} from '../../../application/errors.js';
import type { TaskLogReviewViolation, TaskLogViolation } from '../../../domain/index.js';

/** Un niño registra solo sus propias tareas. */
export class CannotLogForMemberError extends BusinessError {
  readonly code = 'cannot_log_for_member';
  constructor() {
    super('Solo puedes registrar tus propias tareas');
  }
}

export class TaskInactiveError extends BusinessError {
  readonly code = 'task_inactive';
  constructor() {
    super('Esta tarea está desactivada en el catálogo');
  }
}

export class LogOutsidePeriodError extends BusinessError {
  readonly code = 'log_outside_period';
  constructor() {
    super('Solo se pueden registrar tareas hechas en el periodo en curso');
  }
}

export class TaskLogNotFoundError extends BusinessError {
  readonly code = 'task_log_not_found';
  constructor() {
    super('No encontramos ese registro en la familia');
  }
}

/** Revisan los adultos y admins, y nunca sus propios registros. */
export class CannotReviewTaskLogError extends BusinessError {
  readonly code = 'cannot_review_task_log';
  constructor() {
    super('No puedes revisar este registro: lo revisa otro adulto de la familia');
  }
}

export class TaskLogAlreadyReviewedError extends BusinessError {
  readonly code = 'task_log_already_reviewed';
  constructor() {
    super('Este registro ya se revisó');
  }
}

export function taskLogError(violation: TaskLogViolation): BusinessError {
  switch (violation) {
    case 'cannot_log_for_member':
      return new CannotLogForMemberError();
    case 'member_not_found':
      return new MemberNotFoundError();
    case 'task_not_found':
      return new TaskNotFoundError();
    case 'task_inactive':
      return new TaskInactiveError();
    case 'log_outside_period':
      return new LogOutsidePeriodError();
  }
}

export function reviewError(violation: TaskLogReviewViolation): BusinessError {
  return violation === 'cannot_review_task_log'
    ? new CannotReviewTaskLogError()
    : new TaskLogAlreadyReviewedError();
}
