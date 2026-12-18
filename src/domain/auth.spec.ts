import { describe, expect, it } from 'vitest';
import {
  accountNameFromGoogle,
  ATTEMPT_LIMITS,
  attemptRetryAfterSeconds,
  classifyRefreshAttempt,
  expiredSessionsCutoff,
  planGoogleSignIn,
  REFRESH_REUSE_GRACE_MS,
  type RefreshSessionState,
} from './auth.js';

const now = new Date('2026-12-14T12:00:00Z');
const secondsAgo = (s: number) => new Date(now.getTime() - s * 1000);
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000);

const active: RefreshSessionState = { expiresAt: inDays(30), revokedAt: null, replacedById: null };

describe('classifyRefreshAttempt', () => {
  it('un token desconocido no sirve', () => {
    expect(classifyRefreshAttempt(null, now)).toBe('unknown');
  });

  it('un token vigente se puede rotar', () => {
    expect(classifyRefreshAttempt(active, now)).toBe('valid');
  });

  it('un token vencido no sirve, aunque nunca se haya usado', () => {
    expect(classifyRefreshAttempt({ ...active, expiresAt: now }, now)).toBe('expired');
  });

  it('una sesión cerrada con logout no se reactiva', () => {
    expect(classifyRefreshAttempt({ ...active, revokedAt: secondsAgo(1) }, now)).toBe('revoked');
  });

  it('un token recién rotado es una carrera entre pestañas, no un robo', () => {
    const rotated = { ...active, revokedAt: secondsAgo(2), replacedById: 'nueva' };
    expect(classifyRefreshAttempt(rotated, now)).toBe('concurrent');
  });

  it('un token rotado hace rato que vuelve a aparecer se considera reutilizado', () => {
    const rotated = {
      ...active,
      revokedAt: new Date(now.getTime() - REFRESH_REUSE_GRACE_MS - 1),
      replacedById: 'nueva',
    };
    expect(classifyRefreshAttempt(rotated, now)).toBe('reused');
  });

  it('la reutilización tiene prioridad sobre el vencimiento', () => {
    const rotatedAndExpired = {
      expiresAt: secondsAgo(1),
      revokedAt: secondsAgo(3600),
      replacedById: 'nueva',
    };
    expect(classifyRefreshAttempt(rotatedAndExpired, now)).toBe('reused');
  });
});

describe('attemptRetryAfterSeconds', () => {
  const limit = ATTEMPT_LIMITS.loginFailuresPerAccountAndIp;

  it('deja intentar mientras ningún contador llegó a su límite', () => {
    expect(attemptRetryAfterSeconds([{ window: { count: 4, resetInMs: 60_000 }, limit }])).toBe(
      null,
    );
    expect(attemptRetryAfterSeconds([])).toBe(null);
  });

  it('al llegar al límite hay que esperar a que acabe la ventana, redondeando hacia arriba', () => {
    expect(attemptRetryAfterSeconds([{ window: { count: 5, resetInMs: 90_500 }, limit }])).toBe(91);
  });

  it('con varios contadores agotados, espera al que tarda más; nunca menos de 1 segundo', () => {
    const perIp = ATTEMPT_LIMITS.loginFailuresPerIp;
    expect(
      attemptRetryAfterSeconds([
        { window: { count: 5, resetInMs: 10_000 }, limit },
        { window: { count: 50, resetInMs: 600_000 }, limit: perIp },
        { window: { count: 1, resetInMs: 900_000 }, limit: perIp },
      ]),
    ).toBe(600);
    expect(attemptRetryAfterSeconds([{ window: { count: 9, resetInMs: 0 }, limit }])).toBe(1);
  });
});

describe('expiredSessionsCutoff', () => {
  it('conserva las sesiones 30 días después de vencer', () => {
    expect(expiredSessionsCutoff(new Date('2026-12-16T03:30:00Z'))).toEqual(
      new Date('2026-11-16T03:30:00Z'),
    );
  });

  it('acepta otra retención', () => {
    expect(expiredSessionsCutoff(now, 0)).toEqual(now);
  });
});

describe('planGoogleSignIn', () => {
  it('si la cuenta de Google ya está enlazada, entra en ella', () => {
    expect(planGoogleSignIn('u1', { id: 'u2', hasPassword: true })).toEqual({
      kind: 'sign_in',
      userId: 'u1',
    });
  });

  it('enlaza la cuenta con su correo; si tenía contraseña, se borra', () => {
    expect(planGoogleSignIn(null, { id: 'u2', hasPassword: true })).toEqual({
      kind: 'link',
      userId: 'u2',
      dropPassword: true,
    });
    expect(planGoogleSignIn(null, { id: 'u2', hasPassword: false })).toEqual({
      kind: 'link',
      userId: 'u2',
      dropPassword: false,
    });
  });

  it('sin cuenta con ese correo, se crea', () => {
    expect(planGoogleSignIn(null, null)).toEqual({ kind: 'create' });
  });
});

describe('accountNameFromGoogle', () => {
  it('usa el nombre de Google, sin espacios de más', () => {
    expect(accountNameFromGoogle('  Ana   María ', 'ana@x.com')).toBe('Ana María');
  });

  it('lo recorta a 40 caracteres', () => {
    const name = accountNameFromGoogle('a'.repeat(50), 'ana@x.com');
    expect(name).toBe('a'.repeat(40));
  });

  it('sin un nombre útil, usa la parte local del correo', () => {
    expect(accountNameFromGoogle(null, 'ana.reyes@x.com')).toBe('ana.reyes');
    expect(accountNameFromGoogle('A', 'ana.reyes@x.com')).toBe('ana.reyes');
    expect(accountNameFromGoogle('', 'b@x.com')).toBe('Usuario');
  });
});
