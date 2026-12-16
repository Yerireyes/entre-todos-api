import { z } from 'zod';
import { idSchema } from './common.js';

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
    familyTargetPoints: z.int().nullable(),
    /** Miembros activos, en el orden de la familia (admins, adultos y niños). */
    members: z.array(memberProgressSchema),
  })
  .meta({ id: 'PeriodProgress' });
export type PeriodProgress = z.infer<typeof periodProgressSchema>;
