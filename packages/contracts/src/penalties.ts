import { PENALTY_RULE_MODES } from '@entre-todos/domain';
import { z } from 'zod';
import { idSchema } from './common.js';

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

export const resolvePenaltySchema = z.object({
  resolution: z.enum(['done', 'forgiven']),
  note: z.string().trim().max(280).optional(),
});
