import { TASK_LOG_STATUSES } from '../domain/index.js';
import { z } from 'zod';
import { idSchema, pointsSchema } from './common.js';

const taskNameSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(80, 'El nombre no puede pasar de 80 caracteres');
const taskDescriptionSchema = z
  .string()
  .trim()
  .min(1, 'Escribe una descripción o envía null')
  .max(280, 'La descripción no puede pasar de 280 caracteres')
  .nullable();
const estimatedMinutesSchema = z
  .int()
  .min(1, 'Los minutos van de 1 a 600')
  .max(600, 'Los minutos van de 1 a 600')
  .nullable();

/** Tarea propia de la familia. El nombre no se puede repetir (sin distinguir mayúsculas). */
export const createTaskSchema = z
  .object({
    name: taskNameSchema,
    /** Una categoría de la propia familia. `null` = sin categoría. */
    categoryId: idSchema.nullable().default(null),
    /** Peso de la tarea, de 1 a 100. */
    points: pointsSchema,
    description: taskDescriptionSchema.default(null),
    estimatedMinutes: estimatedMinutesSchema.default(null),
  })
  .meta({ id: 'CreateTaskBody' });
export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type CreateTaskBody = z.output<typeof createTaskSchema>;

/**
 * Edición parcial de una tarea: solo cambia lo que se envía (sin valores por defecto a
 * propósito). `active: false` la retira del catálogo sin borrar su historial. Cambiar los
 * puntos no toca los registros ya hechos: cada uno guarda los suyos.
 */
export const updateTaskSchema = z
  .object({
    name: taskNameSchema.optional(),
    categoryId: idSchema.nullable().optional(),
    points: pointsSchema.optional(),
    description: taskDescriptionSchema.optional(),
    estimatedMinutes: estimatedMinutesSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Indica al menos un campo para cambiar',
  })
  .meta({ id: 'UpdateTaskBody' });
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;
export type UpdateTaskBody = z.output<typeof updateTaskSchema>;

export const catalogTaskSchema = z
  .object({
    id: idSchema,
    /** `null` = sin categoría. */
    categoryId: idSchema.nullable(),
    name: z.string(),
    description: z.string().nullable(),
    points: z.int(),
    estimatedMinutes: z.int().nullable(),
    /** Viene del catálogo base; `false` = la creó la familia. */
    isDefault: z.boolean(),
    /** `false` = retirada del catálogo. Solo la ven quienes pueden editarlo. */
    active: z.boolean(),
  })
  .meta({ id: 'CatalogTask' });
export type CatalogTask = z.infer<typeof catalogTaskSchema>;

export const createTaskLogSchema = z.object({
  taskId: idSchema,
  /** Quién hizo la tarea. Si no se indica, el propio miembro que registra. */
  doneByMemberId: idSchema.optional(),
  /** Por defecto, ahora. No se aceptan fechas futuras. */
  doneAt: z.iso
    .datetime({ offset: true })
    .optional()
    .refine((value) => !value || new Date(value).getTime() <= Date.now() + 60_000, {
      message: 'La fecha no puede estar en el futuro',
    }),
  note: z.string().trim().max(280).optional(),
});
export type CreateTaskLogInput = z.input<typeof createTaskLogSchema>;

export const reviewTaskLogSchema = z.object({
  status: z.enum(TASK_LOG_STATUSES).exclude(['pending']),
});
