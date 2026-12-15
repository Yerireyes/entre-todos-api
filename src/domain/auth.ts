/**
 * Reglas de autenticación que no dependen de cómo se guardan ni se firman los tokens.
 */

export const PASSWORD_MIN_LENGTH = 8;
/** Límite superior para que nadie envíe contraseñas gigantes y fuerce hashes caros. */
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Margen durante el cual presentar un refresh token recién rotado se trata como una carrera
 * (dos pestañas renovando a la vez) y no como un robo.
 */
export const REFRESH_REUSE_GRACE_MS = 10_000;

export interface RefreshSessionState {
  expiresAt: Date;
  revokedAt: Date | null;
  /** Sesión que reemplazó a esta al rotar. `null` si se revocó por cierre de sesión. */
  replacedById: string | null;
}

export type RefreshAttempt =
  /** Token vigente: se rota. */
  | 'valid'
  /** No existe (inventado, o de una sesión ya borrada). */
  | 'unknown'
  | 'expired'
  /** La sesión se cerró (logout). */
  | 'revoked'
  /** Se rotó hace instantes: otra petición del mismo cliente ganó la carrera. */
  | 'concurrent'
  /** Se rotó hace tiempo y alguien vuelve a usarlo: el token pudo haber sido robado. */
  | 'reused';

/**
 * Clasifica un intento de renovar la sesión con un refresh token.
 *
 * Con rotación, cada token sirve una sola vez. Si un token ya rotado vuelve a aparecer fuera del
 * margen de carrera, alguien más lo tiene: quien llama debe revocar todas las sesiones del
 * usuario (detección de reutilización, RFC 9700 §4.14.2).
 */
export function classifyRefreshAttempt(
  session: RefreshSessionState | null,
  now: Date,
  graceMs: number = REFRESH_REUSE_GRACE_MS,
): RefreshAttempt {
  if (!session) return 'unknown';
  if (session.revokedAt) {
    if (!session.replacedById) return 'revoked';
    const sinceRotation = now.getTime() - session.revokedAt.getTime();
    return sinceRotation <= graceMs ? 'concurrent' : 'reused';
  }
  if (session.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'valid';
}
