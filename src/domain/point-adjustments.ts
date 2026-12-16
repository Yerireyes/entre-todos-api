/**
 * Ajustes de puntos: un bono o un descuento que un admin aplica a mano, con un motivo. Cuentan en
 * el periodo que contiene su `effectiveAt`, junto a los registros aprobados.
 */
import { canAdjustPoints, type Actor } from './permissions.js';

export type PointAdjustmentViolation = 'cannot_adjust_points' | 'member_not_found';

/**
 * Comprueba un ajuste antes de guardarlo. El miembro tiene que estar activo: el cierre y el
 * progreso solo cuentan a los activos, y un ajuste a quien se dio de baja no contaría.
 */
export function checkPointAdjustment(
  actor: Actor,
  attempt: { memberId: string; member: { active: boolean } | null },
): PointAdjustmentViolation | null {
  if (!canAdjustPoints(actor, attempt.memberId)) return 'cannot_adjust_points';
  if (!attempt.member?.active) return 'member_not_found';
  return null;
}
