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

/** Como mucho `max` intentos en una ventana de `windowMs` que empieza con el primero. */
export interface AttemptLimit {
  readonly max: number;
  readonly windowMs: number;
}

export const ATTEMPT_LIMITS = {
  /**
   * Fallos de login con un mismo correo desde una misma IP. Se cuenta por correo e IP, y no solo
   * por correo, para que nadie pueda bloquear desde fuera la cuenta de otra persona.
   */
  loginFailuresPerAccountAndIp: { max: 5, windowMs: 15 * 60_000 },
  /** Fallos de login desde una IP con cualquier correo: frena a quien prueba muchos correos. */
  loginFailuresPerIp: { max: 50, windowMs: 15 * 60_000 },
  /** Registros desde una IP, salgan bien o no: frena la creación de cuentas en masa. */
  registrationsPerIp: { max: 10, windowMs: 60 * 60_000 },
} as const satisfies Record<string, AttemptLimit>;

/** Estado de un contador: intentos ya hechos en la ventana vigente y cuánto falta para que acabe. */
export interface AttemptWindow {
  count: number;
  resetInMs: number;
}

/**
 * Segundos que hay que esperar antes de un intento nuevo, o `null` si se puede intentar ya. Si
 * varios contadores llegaron a su límite, hay que esperar a que acabe la última de sus ventanas.
 */
export function attemptRetryAfterSeconds(
  checks: ReadonlyArray<{ window: AttemptWindow; limit: AttemptLimit }>,
): number | null {
  const exhausted = checks.filter(({ window, limit }) => window.count >= limit.max);
  if (exhausted.length === 0) return null;
  const waitMs = Math.max(...exhausted.map(({ window }) => window.resetInMs));
  return Math.max(1, Math.ceil(waitMs / 1000));
}

/**
 * Días que se conserva una sesión después de vencer. Mientras existe, presentar su refresh token
 * (aunque ya se haya rotado) se detecta como reutilización y cierra todas las sesiones; una vez
 * borrada, el token solo se rechaza. Con 30 días de vida, un token se vigila unos 60 días.
 */
export const SESSION_RETENTION_AFTER_EXPIRY_DAYS = 30;

/** Las sesiones que vencieron antes de este instante ya se pueden borrar. */
export function expiredSessionsCutoff(
  now: Date,
  retentionDays: number = SESSION_RETENTION_AFTER_EXPIRY_DAYS,
): Date {
  return new Date(now.getTime() - retentionDays * 86_400_000);
}

/** Qué hacer cuando alguien entra con Google. */
export type GoogleSignInPlan =
  /** Esa cuenta de Google ya está enlazada: se entra en su cuenta. */
  | { kind: 'sign_in'; userId: string }
  /**
   * Hay una cuenta con su correo, sin esta cuenta de Google: se enlaza. Google demuestra que el
   * correo es suyo; como aquí los correos no se verifican, cualquiera pudo crear esa cuenta antes
   * con una contraseña. Por eso, si la tenía, se borra y se cierran sus sesiones (ADR 0011).
   */
  | { kind: 'link'; userId: string; dropPassword: boolean }
  /** Nadie usa ese correo: se crea la cuenta, sin contraseña. */
  | { kind: 'create' };

export function planGoogleSignIn(
  linkedUserId: string | null,
  userWithEmail: { id: string; hasPassword: boolean } | null,
): GoogleSignInPlan {
  if (linkedUserId) return { kind: 'sign_in', userId: linkedUserId };
  if (userWithEmail) {
    return { kind: 'link', userId: userWithEmail.id, dropPassword: userWithEmail.hasPassword };
  }
  return { kind: 'create' };
}

export const ACCOUNT_NAME_MAX_LENGTH = 40;

/**
 * Nombre de una cuenta nueva a partir del perfil de Google, con las mismas reglas que al
 * registrarse (de 2 a 40 caracteres). Sin nombre útil, la parte local del correo.
 */
export function accountNameFromGoogle(name: string | null, email: string): string {
  for (const candidate of [name, email.split('@')[0]]) {
    const clean = (candidate ?? '').replaceAll(/\s+/g, ' ').trim();
    const cut = [...clean].slice(0, ACCOUNT_NAME_MAX_LENGTH).join('').trim();
    if ([...cut].length >= 2) return cut;
  }
  return 'Usuario';
}
