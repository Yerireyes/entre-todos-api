import { describe, expect, it } from 'vitest';
import type { Actor } from './permissions.js';
import { checkPointAdjustment } from './point-adjustments.js';

const admin: Actor = { memberId: 'ana', role: 'admin' };
const active = { active: true };

describe('checkPointAdjustment', () => {
  it('un admin ajusta los puntos de otro miembro activo', () => {
    expect(checkPointAdjustment(admin, { memberId: 'mateo', member: active })).toBeNull();
  });

  it('solo los admins, y nunca a sí mismos', () => {
    for (const role of ['adult', 'child'] as const) {
      expect(
        checkPointAdjustment({ memberId: 'beto', role }, { memberId: 'mateo', member: active }),
      ).toBe('cannot_adjust_points');
    }
    expect(checkPointAdjustment(admin, { memberId: 'ana', member: active })).toBe(
      'cannot_adjust_points',
    );
  });

  it('el miembro tiene que ser de la familia y estar activo', () => {
    expect(checkPointAdjustment(admin, { memberId: 'zoe', member: null })).toBe('member_not_found');
    expect(checkPointAdjustment(admin, { memberId: 'beto', member: { active: false } })).toBe(
      'member_not_found',
    );
  });

  it('el permiso va antes que la existencia: un adulto no averigua quién es miembro', () => {
    expect(
      checkPointAdjustment({ memberId: 'beto', role: 'adult' }, { memberId: 'zoe', member: null }),
    ).toBe('cannot_adjust_points');
  });
});
