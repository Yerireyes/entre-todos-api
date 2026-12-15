import { describe, expect, it } from 'vitest';
import {
  classifyRefreshAttempt,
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
