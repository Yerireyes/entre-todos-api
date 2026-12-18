import type { PeriodType } from './enums.js';
import {
  familyPeriodConfig,
  getPeriodContaining,
  type FamilyPeriodFields,
  type PeriodBounds,
  type PeriodConfig,
  type WeekStartsOn,
} from './periods.js';

/*
 * Cambios en la configuración de los periodos de una familia (meta, zona horaria, día de inicio
 * de semana, tipo de periodo).
 *
 * Regla: el periodo en curso cuando se guarda un cambio termina con las reglas con las que
 * empezó. El cambio queda programado y vale desde el inicio del periodo siguiente. Así el
 * periodo que acaba de terminar (y que el worker cierra hasta una hora después) siempre se
 * cierra con sus reglas, y nadie cambia la meta de una semana ya terminada.
 *
 * Si la estructura cambia (zona, día de inicio o tipo), el primer periodo nuevo puede no empezar
 * justo donde acaba el viejo: entre los dos queda un periodo de transición más corto, cuya meta
 * es proporcional a su duración (`share`).
 */

/** Valores de periodo que se pueden programar. Un campo ausente no cambia. */
export interface PeriodSettingsChange {
  timezone?: string;
  weekStartsOn?: WeekStartsOn;
  periodType?: PeriodType;
  targetPoints?: number | null;
}

/** Cambio programado: vale para los periodos que empiezan a partir de `effectiveFrom`. */
export interface PendingPeriodChange extends PeriodSettingsChange {
  effectiveFrom: Date;
}

/** Lo que define los periodos de una familia, incluido el cambio programado. */
export interface FamilyPeriodState extends FamilyPeriodFields {
  targetPoints: number | null;
  /**
   * Inicio de la configuración actual, si llegó por un cambio de estructura. Ningún periodo de
   * esta configuración empieza antes: el primero se recorta (transición).
   */
  periodsSince: Date | null;
  pendingChange: PendingPeriodChange | null;
}

/** Un periodo de la familia con la meta que le corresponde. */
export interface FamilyPeriod extends PeriodBounds {
  targetPoints: number | null;
  /** Fracción de un periodo completo: 1, o menos en un periodo de transición. */
  share: number;
}

const PERIOD_FIELDS = ['timezone', 'weekStartsOn', 'periodType', 'targetPoints'] as const;
const STRUCTURE_FIELDS = ['timezone', 'weekStartsOn', 'periodType'] as const;

function changesStructure(change: PeriodSettingsChange): boolean {
  return STRUCTURE_FIELDS.some((field) => change[field] !== undefined);
}

/** El periodo de `config` que contiene `instant`, recortado para no empezar antes de `since`. */
function clampedPeriod(
  instant: Date,
  config: PeriodConfig,
  since: Date | null,
  targetPoints: number | null,
): FamilyPeriod {
  const period = getPeriodContaining(instant, config);
  if (since && period.start < since && period.end > since) {
    const share =
      (period.end.getTime() - since.getTime()) / (period.end.getTime() - period.start.getTime());
    return { start: since, end: period.end, targetPoints, share };
  }
  return { ...period, targetPoints, share: 1 };
}

/** Configuración que entra con un cambio de estructura: los quincenales cuentan desde él. */
function changedConfig(family: FamilyPeriodState, change: PendingPeriodChange): PeriodConfig {
  const base = familyPeriodConfig(family);
  return {
    type: change.periodType ?? base.type,
    timezone: change.timezone ?? base.timezone,
    weekStartsOn: change.weekStartsOn ?? base.weekStartsOn,
    anchor: change.effectiveFrom,
  };
}

/** Periodo de la familia que contiene `instant`, con la configuración vigente en ese momento. */
export function familyPeriodAt(family: FamilyPeriodState, instant: Date): FamilyPeriod {
  const change = family.pendingChange;
  if (change && instant >= change.effectiveFrom) {
    const targetPoints =
      change.targetPoints === undefined ? family.targetPoints : change.targetPoints;
    if (!changesStructure(change)) {
      return clampedPeriod(instant, familyPeriodConfig(family), family.periodsSince, targetPoints);
    }
    return clampedPeriod(
      instant,
      changedConfig(family, change),
      change.effectiveFrom,
      targetPoints,
    );
  }
  return clampedPeriod(
    instant,
    familyPeriodConfig(family),
    family.periodsSince,
    family.targetPoints,
  );
}

/**
 * El último periodo ya terminado antes del que contiene `instant`. `null` si es anterior a la
 * configuración actual (un cambio de estructura ya aplicado): ese periodo ya no se puede
 * calcular, y se cerró antes de aplicar el cambio.
 */
export function previousFamilyPeriod(
  family: FamilyPeriodState,
  instant: Date,
): FamilyPeriod | null {
  const current = familyPeriodAt(family, instant);
  const before = new Date(current.start.getTime() - 1);
  const pendingStructure = family.pendingChange && changesStructure(family.pendingChange);
  const coveredByPending = pendingStructure && before >= family.pendingChange!.effectiveFrom;
  if (!coveredByPending && family.periodsSince && before < family.periodsSince) return null;
  return familyPeriodAt(family, before);
}

/** Valores de periodo de la familia en vigor, sin el cambio programado. */
function currentValues(family: FamilyPeriodState): Required<PeriodSettingsChange> {
  return {
    timezone: family.timezone,
    weekStartsOn: family.weekStartsOn,
    periodType: family.periodType,
    targetPoints: family.targetPoints,
  };
}

/**
 * Programa `requested` para el inicio del periodo siguiente al que está en curso en `now`.
 * Se combina con lo que ya hubiera programado (lo nuevo manda). Un valor igual al vigente no
 * es un cambio: si no queda ninguno, devuelve `null` (no hay nada programado).
 *
 * `family` debe tener ya aplicado cualquier cambio vencido (`applyDueChange`).
 */
export function schedulePeriodChange(
  family: FamilyPeriodState,
  requested: PeriodSettingsChange,
  now: Date,
): PendingPeriodChange | null {
  const desired: PeriodSettingsChange = { ...family.pendingChange, ...requested };
  const values = currentValues(family);
  const change: PeriodSettingsChange = {};
  for (const field of PERIOD_FIELDS) {
    const value = desired[field];
    if (value !== undefined && value !== values[field]) Object.assign(change, { [field]: value });
  }
  if (Object.keys(change).length === 0) return null;

  // Sin el cambio programado: lo que está en curso ahora se rige por la configuración vigente.
  const current = familyPeriodAt({ ...family, pendingChange: null }, now);
  return { ...change, effectiveFrom: current.end };
}

/** Columnas de periodo de la familia tras aplicar un cambio programado. */
export interface AppliedPeriodChange {
  timezone: string;
  weekStartsOn: WeekStartsOn;
  periodType: PeriodType;
  targetPoints: number | null;
  periodAnchor: Date | null;
  periodsSince: Date | null;
}

/**
 * Si el cambio programado ya está en vigor en `now`, las columnas con el cambio aplicado (y sin
 * nada programado). `null` si no hay cambio o aún no le toca. El resultado describe los mismos
 * periodos que `familyPeriodAt` daba con el cambio pendiente.
 */
export function applyDueChange(family: FamilyPeriodState, now: Date): AppliedPeriodChange | null {
  const change = family.pendingChange;
  if (!change || now < change.effectiveFrom) return null;
  const structure = changesStructure(change);
  return {
    timezone: change.timezone ?? family.timezone,
    weekStartsOn: change.weekStartsOn ?? family.weekStartsOn,
    periodType: change.periodType ?? family.periodType,
    targetPoints: change.targetPoints === undefined ? family.targetPoints : change.targetPoints,
    periodAnchor: structure ? change.effectiveFrom : family.periodAnchor,
    periodsSince: structure ? change.effectiveFrom : family.periodsSince,
  };
}

/** La familia con el cambio vencido ya aplicado (o tal cual si no hay ninguno). */
export function withDueChangeApplied<T extends FamilyPeriodState>(family: T, now: Date): T {
  const applied = applyDueChange(family, now);
  return applied ? { ...family, ...applied, pendingChange: null } : family;
}
