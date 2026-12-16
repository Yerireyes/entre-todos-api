import { TASK_LOG_STATUSES } from '../domain/index.js';
import { z } from 'zod';
import { cursorPageQuerySchema, idSchema } from './common.js';

/** Margen para relojes de cliente algo adelantados. */
const FUTURE_TOLERANCE_MS = 60_000;

/**
 * Registro de una tarea hecha. Los puntos no se envían: se toman de la tarea en ese momento y
 * quedan congelados en el registro (ADR 0003).
 */
export const createTaskLogSchema = z
  .object({
    taskId: idSchema,
    /** Quién hizo la tarea. Si no se indica, el propio miembro que registra. */
    doneByMemberId: idSchema.optional(),
    /** Por defecto, ahora. Tiene que caer en el periodo en curso; no se aceptan fechas futuras. */
    doneAt: z.iso
      .datetime({ offset: true })
      .refine((value) => new Date(value).getTime() <= Date.now() + FUTURE_TOLERANCE_MS, {
        message: 'La fecha no puede estar en el futuro',
      })
      .optional(),
    note: z
      .string()
      .trim()
      .min(1, 'Escribe una nota o no envíes el campo')
      .max(280, 'La nota no puede pasar de 280 caracteres')
      .optional(),
  })
  .meta({ id: 'CreateTaskLogBody' });
export type CreateTaskLogInput = z.input<typeof createTaskLogSchema>;
export type CreateTaskLogBody = z.output<typeof createTaskLogSchema>;

export const reviewTaskLogSchema = z
  .object({
    status: z.enum(TASK_LOG_STATUSES).exclude(['pending']),
  })
  .meta({ id: 'ReviewTaskLogBody' });
export type ReviewTaskLogBody = z.output<typeof reviewTaskLogSchema>;

export const taskLogSchema = z
  .object({
    id: idSchema,
    taskId: idSchema,
    /** Nombre de la tarea, para mostrar el historial sin cruzarlo con el catálogo. */
    taskName: z.string(),
    doneByMemberId: idSchema,
    /** Quién lo registró: puede ser otro miembro (un adulto que registra por un niño). */
    loggedByMemberId: idSchema,
    /** Puntos de la tarea al registrarla. No cambian aunque después se edite la tarea. */
    pointsAwarded: z.int(),
    doneAt: z.iso.datetime(),
    note: z.string().nullable(),
    /** `pending` = espera la aprobación de un adulto; solo cuentan los `approved`. */
    status: z.enum(TASK_LOG_STATUSES),
    reviewedByMemberId: idSchema.nullable(),
    reviewedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'TaskLog' });
export type TaskLog = z.infer<typeof taskLogSchema>;

// ─── Historial paginado por cursor ───────────────────────────────────────────

/** Posición en el historial: el último registro de la página anterior. */
export interface TaskLogCursor {
  doneAt: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cursor opaco (base64url). El cliente lo devuelve tal cual: no debe interpretarlo. */
export function encodeTaskLogCursor(cursor: TaskLogCursor): string {
  return btoa(`${cursor.doneAt.toISOString()}|${cursor.id}`)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** `null` si el cursor no es uno emitido por la API. */
export function decodeTaskLogCursor(value: string): TaskLogCursor | null {
  let text: string;
  try {
    text = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    return null;
  }
  const [iso, id, ...rest] = text.split('|');
  const doneAt = new Date(iso ?? '');
  if (rest.length > 0 || !id || !UUID.test(id) || Number.isNaN(doneAt.getTime())) return null;
  return { doneAt, id };
}

/** Filtros del historial. Del más reciente al más antiguo. */
export const listTaskLogsQuerySchema = cursorPageQuerySchema.extend({
  /** El `nextCursor` de la página anterior. */
  cursor: z
    .string()
    .refine((value) => decodeTaskLogCursor(value) !== null, { message: 'Cursor inválido' })
    .optional(),
  status: z.enum(TASK_LOG_STATUSES).optional(),
  /** Solo los registros de lo que hizo este miembro. */
  memberId: idSchema.optional(),
});
export type ListTaskLogsQuery = z.output<typeof listTaskLogsQuerySchema>;

export const taskLogPageSchema = z
  .object({
    items: z.array(taskLogSchema),
    /** Para pedir la página siguiente; `null` si no hay más. */
    nextCursor: z.string().nullable(),
  })
  .meta({ id: 'TaskLogPage' });
export type TaskLogPage = z.infer<typeof taskLogPageSchema>;
