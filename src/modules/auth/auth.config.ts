import { z } from 'zod';
import type { Env } from '../../config/env.js';

/**
 * Configuración propia del módulo. Vive aquí y no en el `env` global porque solo la necesita el
 * proceso HTTP: el worker arranca sin `JWT_SECRET`.
 */
const authEnvSchema = z.object({
  JWT_SECRET: z
    .string()
    .min(
      32,
      'JWT_SECRET debe tener al menos 32 caracteres (genera uno con: openssl rand -base64 48)',
    ),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /**
   * ID de cliente OAuth de Google (público). Varios separados por comas (web, móvil…). Sin él,
   * entrar con Google responde 503.
   */
  GOOGLE_CLIENT_ID: z.string().optional(),
});

export interface AuthConfig {
  jwtSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  /** Destinatarios válidos de los ID tokens de Google. Vacío = entrar con Google desactivado. */
  googleClientIds: string[];
  /** Cookies solo por HTTPS fuera de desarrollo y tests. */
  secureCookies: boolean;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export function parseAuthConfig(env: Env, source: NodeJS.ProcessEnv = process.env): AuthConfig {
  const result = authEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Configuración de autenticación inválida:\n${z.prettifyError(result.error)}`);
  }
  return {
    jwtSecret: result.data.JWT_SECRET,
    accessTokenTtlSeconds: result.data.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: result.data.REFRESH_TOKEN_TTL_DAYS,
    googleClientIds: (result.data.GOOGLE_CLIENT_ID ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
    secureCookies: env.NODE_ENV === 'production',
  };
}
