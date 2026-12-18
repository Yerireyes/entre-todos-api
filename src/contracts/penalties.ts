import { PENALTY_ASSIGNMENT_STATUSES, PENALTY_RULE_MODES } from '../domain/index.js';
import { z } from 'zod';
import { cursorPageQuerySchema, idSchema } from './common.js';

const penaltyNameSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(60, 'El nombre no puede pasar de 60 caracteres');
const penaltyDescriptionSchema = z
  .string()
  .trim()
  .min(1, 'Escribe una descripción o envía null')
  .max(280, 'La descripción no puede pasar de 280 caracteres')
  .nullable();

/** Penitencia propia de la familia. El nombre no se repite (sin distinguir mayúsculas). */
export const createPenaltySchema = z
  .object({
    name: penaltyNameSchema,
    description: penaltyDescriptionSchema.default(null),
  })
  .meta({ id: 'CreatePenaltyBody' });
export type CreatePenaltyInput = z.input<typeof createPenaltySchema>;
export type CreatePenaltyBody = z.output<typeof createPenaltySchema>;

/**
 * Edición parcial: solo cambia lo que se envía. `active: false` la retira (no se borran: las
 * asignadas la siguen mostrando) y `active: true` la recupera.
 */
export const updatePenaltySchema = z
  .object({
    name: penaltyNameSchema.optional(),
    description: penaltyDescriptionSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Indica al menos un campo para cambiar',
  })
  .meta({ id: 'UpdatePenaltyBody' });
export type UpdatePenaltyInput = z.input<typeof updatePenaltySchema>;
export type UpdatePenaltyBody = z.output<typeof updatePenaltySchema>;

export const penaltySchema = z
  .object({
    id: idSchema,
    name: z.string(),
    description: z.string().nullable(),
    /** Viene del catálogo base; `false` = la creó la familia. */
    isDefault: z.boolean(),
    /** `false` = retirada: el cierre de periodos ya no la elige. */
    active: z.boolean(),
  })
  .meta({ id: 'Penalty' });
export type Penalty = z.infer<typeof penaltySchema>;

export const penaltyListSchema = z
  .object({
    /**
     * Activas e inactivas: primero las del catálogo base, por nombre; luego las propias, de la
     * más antigua a la más nueva.
     */
    penalties: z.array(penaltySchema),
  })
  .meta({ id: 'PenaltyList' });
export type PenaltyList = z.infer<typeof penaltyListSchema>;

const ruleNameSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(80, 'El nombre no puede pasar de 80 caracteres');
const missesRequiredSchema = z
  .int()
  .min(1, 'Los incumplimientos van de 1 a 12')
  .max(12, 'Los incumplimientos van de 1 a 12');
const windowPeriodsSchema = z
  .int()
  .min(1, 'La ventana va de 1 a 24 periodos')
  .max(24, 'La ventana va de 1 a 24 periodos')
  .nullable();

/**
 * Regla de penitencia. `consecutive`: los últimos `missesRequired` periodos sin llegar a la meta.
 * `window`: al menos `missesRequired` incumplimientos en los últimos `windowPeriods` periodos.
 */
export const createPenaltyRuleSchema = z
  .object({
    name: ruleNameSchema,
    mode: z.enum(PENALTY_RULE_MODES),
    missesRequired: missesRequiredSchema,
    /** Solo en `window`, y al menos `missesRequired`. En `consecutive`, `null`. */
    windowPeriods: windowPeriodsSchema.default(null),
    /** Una penitencia de la familia. `null` = una al azar entre las activas. */
    penaltyId: idSchema.nullable().default(null),
  })
  .refine((rule) => rule.mode !== 'consecutive' || rule.windowPeriods === null, {
    message: 'Una regla de periodos seguidos no lleva ventana',
    path: ['windowPeriods'],
  })
  .refine((rule) => rule.mode !== 'window' || (rule.windowPeriods ?? 0) >= rule.missesRequired, {
    message: 'La ventana debe ser mayor o igual a los incumplimientos',
    path: ['windowPeriods'],
  })
  .meta({ id: 'CreatePenaltyRuleBody' });
export type CreatePenaltyRuleInput = z.input<typeof createPenaltyRuleSchema>;
export type CreatePenaltyRuleBody = z.output<typeof createPenaltyRuleSchema>;

/**
 * Edición parcial. Al pasar a `consecutive` la ventana se quita sola; al pasar a `window` hay que
 * enviarla. La combinación resultante se valida contra la regla guardada (422 si no es válida).
 */
export const updatePenaltyRuleSchema = z
  .object({
    name: ruleNameSchema.optional(),
    mode: z.enum(PENALTY_RULE_MODES).optional(),
    missesRequired: missesRequiredSchema.optional(),
    windowPeriods: windowPeriodsSchema.optional(),
    penaltyId: idSchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Indica al menos un campo para cambiar',
  })
  .meta({ id: 'UpdatePenaltyRuleBody' });
export type UpdatePenaltyRuleInput = z.input<typeof updatePenaltyRuleSchema>;
export type UpdatePenaltyRuleBody = z.output<typeof updatePenaltyRuleSchema>;

export const penaltyRuleSchema = z
  .object({
    id: idSchema,
    name: z.string(),
    mode: z.enum(PENALTY_RULE_MODES),
    missesRequired: z.int(),
    windowPeriods: z.int().nullable(),
    /**
     * Penitencia fija. `null` = una al azar entre las activas. Si `active` es `false`, el cierre
     * también elige una al azar.
     */
    penalty: z.object({ id: idSchema, name: z.string(), active: z.boolean() }).nullable(),
    /** `false` = desactivada: el cierre de periodos no la tiene en cuenta. */
    active: z.boolean(),
  })
  .meta({ id: 'PenaltyRule' });
export type PenaltyRule = z.infer<typeof penaltyRuleSchema>;

export const penaltyRuleListSchema = z
  .object({
    /** Activas e inactivas, de la más antigua a la más nueva. */
    rules: z.array(penaltyRuleSchema),
  })
  .meta({ id: 'PenaltyRuleList' });
export type PenaltyRuleList = z.infer<typeof penaltyRuleListSchema>;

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
