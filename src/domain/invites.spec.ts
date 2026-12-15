import { describe, expect, it } from 'vitest';
import { checkCanInvite, checkInvite, INVITE_TTL_MS, inviteExpiresAt } from './invites.js';

const now = new Date('2026-12-15T12:00:00Z');
const unclaimed = { userId: null, active: true };
const pending = (overrides: Partial<Parameters<typeof checkInvite>[0]> = {}) => ({
  expiresAt: inviteExpiresAt(now),
  acceptedAt: null,
  member: unclaimed,
  ...overrides,
});

describe('invitaciones', () => {
  it('caducan a los 7 días', () => {
    expect(inviteExpiresAt(now).getTime() - now.getTime()).toBe(INVITE_TTL_MS);
    expect(INVITE_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('solo se invita a un miembro activo sin cuenta', () => {
    expect(checkCanInvite(unclaimed)).toBeNull();
    expect(checkCanInvite({ userId: 'u-1', active: true })).toBe('member_has_account');
    expect(checkCanInvite({ userId: null, active: false })).toBe('member_inactive');
  });

  it('una invitación pendiente y vigente es válida', () => {
    expect(checkInvite(pending(), now)).toBeNull();
  });

  it('caduca justo en su fecha de vencimiento', () => {
    const expiresAt = new Date(now.getTime() + 1);
    expect(checkInvite(pending({ expiresAt }), now)).toBeNull();
    expect(checkInvite(pending({ expiresAt }), expiresAt)).toBe('invite_expired');
  });

  it('sirve una sola vez, también si el miembro ya tiene cuenta por otra vía', () => {
    expect(checkInvite(pending({ acceptedAt: now }), now)).toBe('invite_already_used');
    expect(checkInvite(pending({ member: { userId: 'u-1', active: true } }), now)).toBe(
      'invite_already_used',
    );
  });

  it('deja de servir si el miembro se dio de baja', () => {
    expect(checkInvite(pending({ member: { userId: null, active: false } }), now)).toBe(
      'invite_not_found',
    );
  });

  it('no se acepta con una cuenta que ya está en la familia', () => {
    expect(checkInvite(pending(), now, true)).toBe('already_member');
  });

  it('una invitación usada se informa como usada aunque además haya caducado', () => {
    const expired = new Date(now.getTime() - 1);
    expect(checkInvite(pending({ acceptedAt: expired, expiresAt: expired }), now)).toBe(
      'invite_already_used',
    );
  });
});
