import { TASK_LOG_STATUSES } from '@entre-todos/domain';
import { z } from 'zod';
import { idSchema, pointsSchema } from './common.js';

export const createTaskSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(280).optional(),
  categoryId: idSchema.nullable().default(null),
  points: pointsSchema,
  estimatedMinutes: z.int().min(1).max(600).nullable().default(null),
});
export type CreateTaskInput = z.input<typeof createTaskSchema>;

export const updateTaskSchema = createTaskSchema.partial().extend({
  active: z.boolean().optional(),
});
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;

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
