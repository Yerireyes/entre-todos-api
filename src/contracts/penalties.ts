import { PENALTY_ASSIGNMENT_STATUSES, PENALTY_RULE_MODES } from '../domain/index.js';
import { z } from 'zod';
import { cursorPageQuerySchema, idSchema } from './common.js';

export const createPenaltySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(280).optional(),
});
export type CreatePenaltyInput = z.input<typeof createPenaltySchema>;

export const createPenaltyRuleSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    mode: z.enum(PENALTY_RULE_MODES),
    missesRequired: z.int().min(1).max(12),
    windowPeriods: z.int().min(1).max(24).nullable().default(null),
    /** `null` = una penitencia al azar entre las activas. */
    penaltyId: idSchema.nullable().default(null),
  })
  .refine((rule) => rule.mode !== 'window' || (rule.windowPeriods ?? 0) >= rule.missesRequired, {
    message: 'La ventana debe ser mayor o igual a los incumplimientos',
    path: ['windowPeriods'],
  });
export type CreatePenaltyRuleInput = z.input<typeof createPenaltyRuleSchema>;

/** Un adulto la da por cumplida (`done`); solo un admin la perdona (`forgiven`). */
export const resolvePenaltySchema = z
  .object({
    resolution: z.enum(['done', 'forgiven']),
    note: z
      .string()
      .trim()
      .min(1, 'Escribe una nota o no envíes el campo')
      .max(280, 'La nota no puede pasar de 280 caracteres')
      .optional(),
  })
  .meta({ id: 'ResolvePenaltyBody' });
export type ResolvePenaltyBody = z.output<typeof resolvePenaltySchema>;

/** Una penitencia que el cierre de un periodo asignó a un miembro. */
export const penaltyAssignmentSchema = z
  .object({
    id: idSchema,
    memberId: idSchema,
    penalty: z.object({ id: idSchema, name: z.string(), description: z.string().nullable() }),
    /** Regla que la disparó; `null` si esa regla ya se borró. */
    ruleName: z.string().nullable(),
    /** Periodo incumplido que la originó, `[start, end)`. */
    period: z.object({ start: z.iso.datetime(), end: z.iso.datetime() }).nullable(),
    status: z.enum(PENALTY_ASSIGNMENT_STATUSES),
    dueAt: z.iso.datetime().nullable(),
    resolvedAt: z.iso.datetime().nullable(),
    resolvedByMemberId: idSchema.nullable(),
    /** Nota de quien la resolvió. */
    note: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'PenaltyAssignment' });
export type PenaltyAssignment = z.infer<typeof penaltyAssignmentSchema>;

/** Filtros de las penitencias asignadas. De la más reciente a la más antigua. */
export const listPenaltyAssignmentsQuerySchema = cursorPageQuerySchema.extend({
  status: z.enum(PENALTY_ASSIGNMENT_STATUSES).optional(),
  /** Solo las de este miembro. */
  memberId: idSchema.optional(),
});
export type ListPenaltyAssignmentsQuery = z.output<typeof listPenaltyAssignmentsQuerySchema>;

export const penaltyAssignmentPageSchema = z
  .object({
    items: z.array(penaltyAssignmentSchema),
    /** Para pedir la página siguiente; `null` si no hay más. */
    nextCursor: z.string().nullable(),
  })
  .meta({ id: 'PenaltyAssignmentPage' });
export type PenaltyAssignmentPage = z.infer<typeof penaltyAssignmentPageSchema>;
