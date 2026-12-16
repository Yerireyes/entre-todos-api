/** Errores de negocio de los ajustes de puntos. El filtro global los traduce y conserva su `code`. */
import { BusinessError, MemberNotFoundError } from '../../../application/errors.js';
import type { PointAdjustmentViolation } from '../../../domain/index.js';

/** Solo un admin ajusta puntos, y nunca los suyos. */
export class CannotAdjustPointsError extends BusinessError {
  readonly code = 'cannot_adjust_points';
  constructor() {
    super('Solo un admin puede ajustar puntos, y no los suyos');
  }
}

export function pointAdjustmentError(violation: PointAdjustmentViolation): BusinessError {
  return violation === 'cannot_adjust_points'
    ? new CannotAdjustPointsError()
    : new MemberNotFoundError();
}
