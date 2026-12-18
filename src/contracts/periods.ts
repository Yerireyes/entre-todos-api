import { PENALTY_ASSIGNMENT_STATUSES } from '../domain/index.js';
import { z } from 'zod';
import { cursorPageQuerySchema, idSchema } from './common.js';

export const memberProgressSchema = z
  .object({
    memberId: idSchema,
    /** Meta del periodo: la fija del miembro o su parte de la meta familiar por capacidad. */
    targetPoints: z.int(),
    /** Registros aprobados y ajustes del periodo. */
    earnedPoints: z.int(),
    /** Registros que esperan aprobación: aún no cuentan para la meta. */
    pendingPoints: z.int(),
    /** Ya alcanzó la meta. Una meta de 0 siempre se cumple. */
    met: z.boolean(),
  })
  .meta({ id: 'MemberProgress' });
export type MemberProgress = z.infer<typeof memberProgressSchema>;

/** Progreso del periodo en curso, con las mismas reglas con las que se cerrará. */
export const periodProgressSchema = z
  .object({
    /** Intervalo semiabierto [start, end), calculado en la zona horaria de la familia. */
    period: z.object({ start: z.iso.datetime(), end: z.iso.datetime() }),
    /** Meta familiar de este periodo; en un periodo de transición, ya reducida en proporción. */
    familyTargetPoints: z.int().nullable(),
    /** Miembros activos, en el orden de la familia (admins, adultos y niños). */
    members: z.array(memberProgressSchema),
  })
  .meta({ id: 'PeriodProgress' });
export type PeriodProgress = z.infer<typeof periodProgressSchema>;

// ─── Historial de periodos cerrados ──────────────────────────────────────────

export const memberPeriodResultSchema = z
  .object({
    memberId: idSchema,
    targetPoints: z.int(),
    earnedPoints: z.int(),
    met: z.boolean(),
    /** Penitencias que le asignó este cierre, con su estado actual. */
    penalties: z.array(
      z.object({
        /** El `id` de la penitencia asignada (ver `penalty-assignments`). */
        id: idSchema,
        name: z.string(),
        status: z.enum(PENALTY_ASSIGNMENT_STATUSES),
      }),
    ),
  })
  .meta({ id: 'MemberPeriodResult' });
export type MemberPeriodResult = z.infer<typeof memberPeriodResultSchema>;

/** Un periodo ya cerrado por el worker, con el resultado de cada miembro evaluado. */
export const closedPeriodSchema = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    /** En el orden de la familia (admins, adultos y niños). Incluye a quien ya se dio de baja. */
    members: z.array(memberPeriodResultSchema),
  })
  .meta({ id: 'ClosedPeriod' });
export type ClosedPeriod = z.infer<typeof closedPeriodSchema>;

/** Del periodo más reciente al más antiguo. */
export const listClosedPeriodsQuerySchema = cursorPageQuerySchema;
export type ListClosedPeriodsQuery = z.output<typeof listClosedPeriodsQuerySchema>;

export const closedPeriodPageSchema = z
  .object({
    items: z.array(closedPeriodSchema),
    /** Para pedir la página siguiente; `null` si no hay más. */
    nextCursor: z.string().nullable(),
  })
  .meta({ id: 'ClosedPeriodPage' });
export type ClosedPeriodPage = z.infer<typeof closedPeriodPageSchema>;
