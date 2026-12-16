import { z } from 'zod';
import { cursorPageQuerySchema, idSchema } from './common.js';

/**
 * Bono (puntos positivos) o descuento (negativos) que un admin aplica a otro miembro. Cuenta en
 * el periodo en curso, junto a sus registros aprobados.
 */
export const createPointAdjustmentSchema = z
  .object({
    memberId: idSchema,
    points: z
      .int()
      .min(-100, 'Los puntos van de -100 a 100')
      .max(100, 'Los puntos van de -100 a 100')
      .refine((points) => points !== 0, { message: 'Los puntos no pueden ser 0' }),
    /** Se le muestra al miembro junto al ajuste. */
    reason: z
      .string()
      .trim()
      .min(3, 'El motivo debe tener al menos 3 caracteres')
      .max(200, 'El motivo no puede pasar de 200 caracteres'),
  })
  .meta({ id: 'CreatePointAdjustmentBody' });
export type CreatePointAdjustmentInput = z.input<typeof createPointAdjustmentSchema>;
export type CreatePointAdjustmentBody = z.output<typeof createPointAdjustmentSchema>;

export const pointAdjustmentSchema = z
  .object({
    id: idSchema,
    memberId: idSchema,
    points: z.int(),
    reason: z.string(),
    /** Decide en qué periodo cuenta. */
    effectiveAt: z.iso.datetime(),
    /** El admin que lo aplicó; `null` si ese miembro ya no existe. */
    createdByMemberId: idSchema.nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'PointAdjustment' });
export type PointAdjustment = z.infer<typeof pointAdjustmentSchema>;

/** Del más reciente al más antiguo. */
export const listPointAdjustmentsQuerySchema = cursorPageQuerySchema.extend({
  /** Solo los ajustes de este miembro. */
  memberId: idSchema.optional(),
});
export type ListPointAdjustmentsQuery = z.output<typeof listPointAdjustmentsQuerySchema>;

export const pointAdjustmentPageSchema = z
  .object({
    items: z.array(pointAdjustmentSchema),
    /** Para pedir la página siguiente; `null` si no hay más. */
    nextCursor: z.string().nullable(),
  })
  .meta({ id: 'PointAdjustmentPage' });
export type PointAdjustmentPage = z.infer<typeof pointAdjustmentPageSchema>;
