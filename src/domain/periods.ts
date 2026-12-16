import { TZDate } from '@date-fns/tz';
import { addMonths, addWeeks, differenceInCalendarDays, startOfMonth, startOfWeek } from 'date-fns';
import type { PeriodType } from './enums.js';

export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface PeriodConfig {
  type: PeriodType;
  /** Zona horaria IANA de la familia, p. ej. `America/Mexico_City`. */
  timezone: string;
  /** 0 = domingo, 1 = lunes, ... */
  weekStartsOn: WeekStartsOn;
  /** Solo para periodos quincenales: un instante dentro del primer periodo. */
  anchor?: Date | null;
}

/** Intervalo semiabierto [start, end) en instantes UTC. */
export interface PeriodBounds {
  start: Date;
  end: Date;
}

/**
 * Periodo que contiene `instant`, calculado en la zona horaria de la familia.
 * Respeta los cambios de horario: una semana con cambio de hora dura 167 o 169 horas.
 */
export function getPeriodContaining(instant: Date, config: PeriodConfig): PeriodBounds {
  if (!isValidTimeZone(config.timezone)) {
    throw new RangeError(`Zona horaria inválida: ${config.timezone}`);
  }
  if (Number.isNaN(instant.getTime())) throw new RangeError('Fecha inválida');
  const local = new TZDate(instant.getTime(), config.timezone);
  const weekOptions = { weekStartsOn: config.weekStartsOn };

  let start: TZDate;
  let end: TZDate;
  switch (config.type) {
    case 'weekly': {
      start = startOfWeek(local, weekOptions);
      end = addWeeks(start, 1);
      break;
    }
    case 'biweekly': {
      const weekStart = startOfWeek(local, weekOptions);
      const anchorWeekStart = startOfWeek(
        new TZDate((config.anchor ?? new Date(0)).getTime(), config.timezone),
        weekOptions,
      );
      const weeksSinceAnchor = Math.round(differenceInCalendarDays(weekStart, anchorWeekStart) / 7);
      const offset = ((weeksSinceAnchor % 2) + 2) % 2;
      start = addWeeks(weekStart, -offset);
      end = addWeeks(start, 2);
      break;
    }
    case 'monthly': {
      start = startOfMonth(local);
      end = addMonths(start, 1);
      break;
    }
  }
  return { start: new Date(start.getTime()), end: new Date(end.getTime()) };
}

/** Campos de una familia que definen sus periodos. */
export interface FamilyPeriodFields {
  periodType: PeriodType;
  timezone: string;
  weekStartsOn: WeekStartsOn;
  periodAnchor: Date | null;
  createdAt: Date;
}

/** Configuración de periodos de una familia. Sin ancla, los quincenales cuentan desde su creación. */
export function familyPeriodConfig(family: FamilyPeriodFields): PeriodConfig {
  return {
    type: family.periodType,
    timezone: family.timezone,
    weekStartsOn: family.weekStartsOn,
    anchor: family.periodAnchor ?? family.createdAt,
  };
}

/** El último periodo ya terminado antes del que contiene `instant`. */
export function getPreviousPeriod(instant: Date, config: PeriodConfig): PeriodBounds {
  const current = getPeriodContaining(instant, config);
  return getPeriodContaining(new Date(current.start.getTime() - 1), config);
}

const validTimeZones = new Set<string>();

/** Comprueba que el texto sea una zona horaria IANA válida. */
export function isValidTimeZone(timezone: string): boolean {
  if (validTimeZones.has(timezone)) return true;
  try {
    // Lanza RangeError si la zona no existe.
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone: timezone }).resolvedOptions();
    if (!resolved.timeZone) return false;
    validTimeZones.add(timezone);
    return true;
  } catch {
    return false;
  }
}
