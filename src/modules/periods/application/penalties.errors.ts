/** Errores de negocio de las penitencias asignadas. El filtro global conserva su `code`. */
import { BusinessError } from '../../../application/errors.js';
import type { PenaltyResolutionViolation } from '../../../domain/index.js';

export class PenaltyAssignmentNotFoundError extends BusinessError {
  readonly code = 'penalty_assignment_not_found';
  constructor() {
    super('No encontramos esa penitencia en la familia');
  }
}

/** Un adulto la da por cumplida, solo un admin la perdona, y nadie resuelve las suyas. */
export class CannotResolvePenaltyError extends BusinessError {
  readonly code = 'cannot_resolve_penalty';
  constructor() {
    super(
      'No puedes resolver esta penitencia: la resuelve otro adulto, o un admin si es perdonarla',
    );
  }
}

export class PenaltyAlreadyResolvedError extends BusinessError {
  readonly code = 'penalty_already_resolved';
  constructor() {
    super('Esta penitencia ya se resolvió');
  }
}

export function resolutionError(violation: PenaltyResolutionViolation): BusinessError {
  return violation === 'cannot_resolve_penalty'
    ? new CannotResolvePenaltyError()
    : new PenaltyAlreadyResolvedError();
}
