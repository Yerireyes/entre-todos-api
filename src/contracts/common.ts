import { isValidTimeZone } from '../domain/index.js';
import { z } from 'zod';

export const idSchema = z.uuid();

export const timezoneSchema = z.string().refine(isValidTimeZone, {
  message: 'Zona horaria inválida (usa un nombre IANA, p. ej. America/Lima)',
});

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal, p. ej. #2a9d8f');

export const pointsSchema = z.int().min(1).max(100);

/** Paginación por cursor para listados grandes (historial de registros). */
export const cursorPageQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type CursorPageQuery = z.infer<typeof cursorPageQuerySchema>;

/** Forma estándar de los errores de la API. */
export const apiErrorSchema = z
  .object({
    statusCode: z.int(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  })
  .meta({ id: 'ApiError' });
export type ApiError = z.infer<typeof apiErrorSchema>;
