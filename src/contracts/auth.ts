import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../domain/index.js';
import { z } from 'zod';
import { displayNameSchema, idSchema } from './common.js';

/** Correo normalizado: sin espacios y en minúsculas (la BD además lo indexa con lower()). */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Correo inválido').max(254));

export const registerBodySchema = z.object({
  email: emailSchema,
  name: displayNameSchema,
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`)
    .max(PASSWORD_MAX_LENGTH, `La contraseña no puede pasar de ${PASSWORD_MAX_LENGTH} caracteres`),
});
export type RegisterBody = z.output<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: emailSchema,
  // Sin reglas de longitud mínima: un login no debe revelar la política de contraseñas.
  password: z.string().min(1, 'Escribe tu contraseña').max(PASSWORD_MAX_LENGTH),
});
export type LoginBody = z.output<typeof loginBodySchema>;

export const authUserSchema = z.object({
  id: idSchema,
  email: z.email(),
  name: z.string(),
  emailVerified: z.boolean(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/**
 * Respuesta de registro, login y renovación. El refresh token no va aquí: viaja en una cookie
 * httpOnly que JavaScript no puede leer.
 */
/**
 * Entrar con Google: el ID token (JWT) que da Google Identity Services al pulsar su botón. Crea
 * la cuenta si no existe; si ya hay una con ese correo, la enlaza (y borra su contraseña).
 */
export const googleLoginBodySchema = z.object({
  idToken: z.string().min(1, 'Falta el token de Google').max(8192),
});
export type GoogleLoginBody = z.output<typeof googleLoginBodySchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  /** Segundos de vida del access token. */
  expiresIn: z.int().positive(),
  user: authUserSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;
