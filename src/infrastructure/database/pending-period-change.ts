import type { PendingPeriodChange, WeekStartsOn } from '../../domain/index.js';
import type { StoredPendingPeriodChange } from './schema.js';

/** Cambio programado de la columna `families.pending_change` al del dominio. */
export function fromStoredPendingChange(
  stored: StoredPendingPeriodChange | null,
): PendingPeriodChange | null {
  if (!stored) return null;
  const { effectiveFrom, weekStartsOn, ...rest } = stored;
  return {
    ...rest,
    ...(weekStartsOn === undefined ? {} : { weekStartsOn: weekStartsOn as WeekStartsOn }),
    effectiveFrom: new Date(effectiveFrom),
  };
}

/** Cambio programado del dominio a lo que se guarda en `families.pending_change`. */
export function toStoredPendingChange(
  change: PendingPeriodChange | null,
): StoredPendingPeriodChange | null {
  if (!change) return null;
  return { ...change, effectiveFrom: change.effectiveFrom.toISOString() };
}
