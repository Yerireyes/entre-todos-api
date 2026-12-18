import { isValidTimeZone } from '../domain/index.js';
import { z } from 'zod';

export const idSchema = z.uuid();

export const timezoneSchema = z.string().refine(isValidTimeZone, {
  message: 'Zona horaria inválida (usa un nombre IANA, p. ej. America/Lima)',
});

/** Nombre de una persona: el de un miembro y el de una cuenta (que pasa a ser el del fundador). */
export const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(40, 'El nombre no puede pasar de 40 caracteres');

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal, p. ej. #2a9d8f');

export const pointsSchema = z
  .int()
  .min(1, 'Los puntos van de 1 a 100')
  .max(100, 'Los puntos van de 1 a 100');

/** Posición en un listado por cursor: el último elemento de la página anterior. */
export interface PageCursor {
  /** Instante por el que se ordena el listado (p. ej. `doneAt` de un registro). */
  at: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cursor opaco (base64url). El cliente lo devuelve tal cual: no debe interpretarlo. */
export function encodePageCursor(cursor: PageCursor): string {
  return btoa(`${cursor.at.toISOString()}|${cursor.id}`)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** `null` si el cursor no es uno emitido por la API. */
export function decodePageCursor(value: string): PageCursor | null {
  let text: string;
  try {
    text = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  } catch {
    return null;
  }
  const [iso, id, ...rest] = text.split('|');
  const at = new Date(iso ?? '');
  if (rest.length > 0 || !id || !UUID.test(id) || Number.isNaN(at.getTime())) return null;
  return { at, id };
}

/** Paginación por cursor para listados grandes, del más reciente al más antiguo. */
export const cursorPageQuerySchema = z.object({
  /** El `nextCursor` de la página anterior. */
  cursor: z
    .string()
    .refine((value) => decodePageCursor(value) !== null, { message: 'Cursor inválido' })
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type CursorPageQuery = z.infer<typeof cursorPageQuerySchema>;

/**
 * Códigos de error estables, para cuando el estado HTTP no basta para distinguir el caso (p. ej.
 * dos 409 distintos en la misma ruta). El `message` es para mostrar; el `code`, para decidir.
 */
export const API_ERROR_CODES = [
  'family_not_found',
  'member_not_found',
  'not_family_admin',
  'admin_requires_account',
  'last_admin',
  'period_change_in_progress',
  'account_not_found',
  'member_has_account',
  'member_inactive',
  'invite_not_found',
  'invite_expired',
  'invite_already_used',
  'already_member',
  'cannot_manage_catalog',
  'task_not_found',
  'category_not_found',
  'task_name_taken',
  'category_name_taken',
  'category_has_tasks',
  'category_order_outdated',
  'cannot_log_for_member',
  'task_inactive',
  'log_outside_period',
  'task_log_not_found',
  'cannot_review_task_log',
  'task_log_already_reviewed',
  'penalty_assignment_not_found',
  'cannot_resolve_penalty',
  'penalty_already_resolved',
  'penalty_not_found',
  'penalty_name_taken',
  'penalty_rule_not_found',
  'invalid_penalty_rule',
  'cannot_adjust_points',
  'too_many_attempts',
  'invalid_google_token',
  'google_login_unavailable',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Forma estándar de los errores de la API. */
export const apiErrorSchema = z
  .object({
    statusCode: z.int(),
    /** Solo en los errores de negocio que lo necesitan; los de validación usan `issues`. */
    code: z.enum(API_ERROR_CODES).optional(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  })
  .meta({ id: 'ApiError' });
export type ApiError = z.infer<typeof apiErrorSchema>;
