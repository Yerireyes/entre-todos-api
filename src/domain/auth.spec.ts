import { describe, expect, it } from 'vitest';
import {
  ATTEMPT_LIMITS,
  attemptRetryAfterSeconds,
  classifyRefreshAttempt,
  expiredSessionsCutoff,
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
