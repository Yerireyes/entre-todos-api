import type { PenaltyAssignmentStatus, PenaltyRuleMode } from './enums.js';
import { canResolvePenalty, type Actor, type PenaltyResolution } from './permissions.js';

export interface PenaltyRule {
  mode: PenaltyRuleMode;
  /** Cuántos incumplimientos hacen falta para disparar la penitencia. */
  missesRequired: number;
  /** Solo para `window`: cuántos periodos recientes se miran. */
  windowPeriods?: number | null;
}

export interface PeriodHistoryEntry {
  met: boolean;
  /** Si en ese periodo esta misma regla ya disparó una penitencia. */
  triggeredPenalty: boolean;
}

/**
 * Decide si una regla dispara una penitencia al cerrar el periodo más reciente.
 *
 * `history` va del periodo más antiguo al más reciente; el último elemento es el periodo que
 * se acaba de cerrar. Solo cuentan los periodos posteriores a la última vez que la regla se
 * disparó, para no castigar dos veces los mismos incumplimientos.
 *
 * - `consecutive`: los últimos `missesRequired` periodos son incumplimientos.
 * - `window`: al menos `missesRequired` incumplimientos en los últimos `windowPeriods` periodos.
 */
export function shouldTriggerPenalty(
  history: readonly PeriodHistoryEntry[],
  rule: PenaltyRule,
): boolean {
  validateRule(rule);
  const latest = history.at(-1);
  if (!latest || latest.met) return false;

  const lastTrigger = history.findLastIndex((entry) => entry.triggeredPenalty);
  const relevant = history.slice(lastTrigger + 1);

  if (rule.mode === 'consecutive') {
    let trailingMisses = 0;
    for (let i = relevant.length - 1; i >= 0 && !relevant[i]?.met; i--) trailingMisses++;
    return trailingMisses >= rule.missesRequired;
  }

  const window = relevant.slice(-(rule.windowPeriods ?? rule.missesRequired));
  return window.filter((entry) => !entry.met).length >= rule.missesRequired;
}

/**
 * Penitencia que se asigna: la fija de la regla si sigue activa; si no, una al azar entre las
 * activas de la familia. `null` si la familia no tiene penitencias activas.
 */
export function pickPenalty(
  rulePenaltyId: string | null,
  activePenaltyIds: readonly string[],
  random: () => number = Math.random,
): string | null {
  if (rulePenaltyId && activePenaltyIds.includes(rulePenaltyId)) return rulePenaltyId;
  if (activePenaltyIds.length === 0) return null;
  const index = Math.min(
    Math.floor(random() * activePenaltyIds.length),
    activePenaltyIds.length - 1,
  );
  return activePenaltyIds[index] ?? null;
}

export function validateRule(rule: PenaltyRule): void {
  if (!Number.isInteger(rule.missesRequired) || rule.missesRequired < 1) {
    throw new RangeError('missesRequired debe ser un entero >= 1');
  }
  if (rule.mode === 'window') {
    const window = rule.windowPeriods ?? 0;
    if (!Number.isInteger(window) || window < rule.missesRequired) {
      throw new RangeError('windowPeriods debe ser un entero >= missesRequired');
    }
  }
}

export type PenaltyResolutionViolation = 'cannot_resolve_penalty' | 'penalty_already_resolved';

/**
 * Resolver una penitencia asignada: un adulto la da por cumplida y solo un admin la perdona
 * (`canResolvePenalty`). Nadie resuelve las suyas, y una penitencia se resuelve una sola vez.
 */
export function checkPenaltyResolution(
  actor: Actor,
  assignment: { memberId: string; status: PenaltyAssignmentStatus },
  resolution: PenaltyResolution,
): PenaltyResolutionViolation | null {
  if (assignment.memberId === actor.memberId || !canResolvePenalty(actor, resolution)) {
    return 'cannot_resolve_penalty';
  }
  if (assignment.status !== 'pending') return 'penalty_already_resolved';
  return null;
}

/** Lo que define cuándo dispara una regla. */
export interface PenaltyRuleShape {
  mode: PenaltyRuleMode;
  missesRequired: number;
  windowPeriods: number | null;
}

/**
 * Aplica un cambio parcial a una regla. Al pasar a `consecutive` la ventana se quita sola. Devuelve
 * `null` si el resultado no es válido: una ventana en una regla `consecutive`, una regla `window`
 * sin ventana o con una ventana menor que los incumplimientos.
 */
export function changePenaltyRule(
  current: PenaltyRuleShape,
  change: Partial<PenaltyRuleShape>,
): PenaltyRuleShape | null {
  const mode = change.mode ?? current.mode;
  const missesRequired = change.missesRequired ?? current.missesRequired;
  if (mode === 'consecutive') {
    if (change.windowPeriods != null) return null;
    return { mode, missesRequired, windowPeriods: null };
  }
  const windowPeriods =
    change.windowPeriods === undefined ? current.windowPeriods : change.windowPeriods;
  if (windowPeriods === null || windowPeriods < missesRequired) return null;
  return { mode, missesRequired, windowPeriods };
}
