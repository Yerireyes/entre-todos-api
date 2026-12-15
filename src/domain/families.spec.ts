import { describe, expect, it } from 'vitest';
import type { MemberRole } from './enums.js';
import {
  checkMemberChange,
  compareMembers,
  MEMBER_COLORS,
  memberOfUser,
  pickMemberColor,
} from './families.js';

const member = (
  name: string,
  role: MemberRole,
  day: number,
  extra: { userId?: string | null; active?: boolean } = {},
) => ({
  id: name,
  name,
  role,
  userId: extra.userId ?? null,
  active: extra.active ?? true,
  createdAt: new Date(Date.UTC(2026, 11, day)),
});

/** Ana administra; Beto es adulto con cuenta; Mateo, un niño sin cuenta. */
const family = () => [
  member('Ana', 'admin', 1, { userId: 'u-ana' }),
  member('Beto', 'adult', 2, { userId: 'u-beto' }),
  member('Mateo', 'child', 3),
];

describe('familias', () => {
  it('el usuario actúa con su miembro activo', () => {
    const members = [member('Mateo', 'child', 1), member('Ana', 'adult', 2, { userId: 'u-ana' })];
    expect(memberOfUser(members, 'u-ana')?.name).toBe('Ana');
    expect(memberOfUser(members, 'u-otro')).toBeNull();
  });

  it('un miembro dado de baja ya no da acceso', () => {
    const members = [member('Ana', 'adult', 1, { userId: 'u-ana', active: false })];
    expect(memberOfUser(members, 'u-ana')).toBeNull();
  });

  it('ordena por rol y, dentro de cada rol, por antigüedad', () => {
    const members = [
      member('Mateo', 'child', 1),
      member('Papá', 'adult', 3),
      member('Valeria', 'adult', 2),
      member('Mamá', 'admin', 4),
    ];
    expect(members.toSorted(compareMembers).map((m) => m.name)).toEqual([
      'Mamá',
      'Valeria',
      'Papá',
      'Mateo',
    ]);
  });

  describe('colores', () => {
    it('elige el primer color libre de la paleta, sin importar mayúsculas', () => {
      expect(pickMemberColor([])).toBe(MEMBER_COLORS[0]);
      expect(pickMemberColor([MEMBER_COLORS[0].toUpperCase(), null, '#000000'])).toBe(
        MEMBER_COLORS[1],
      );
    });

    it('con la paleta llena, repite el menos usado', () => {
      const used = [...MEMBER_COLORS, MEMBER_COLORS[0], MEMBER_COLORS[1]];
      expect(pickMemberColor(used)).toBe(MEMBER_COLORS[2]);
    });
  });

  describe('reglas de administración', () => {
    it('permite cambios que no tocan la administración', () => {
      expect(checkMemberChange(family(), 'Mateo', { active: false })).toBeNull();
      expect(checkMemberChange(family(), 'Beto', { role: 'admin' })).toBeNull();
      expect(checkMemberChange(family(), 'Ana', {})).toBeNull();
    });

    it('un miembro sin cuenta no puede ser admin', () => {
      expect(checkMemberChange(family(), 'Mateo', { role: 'admin' })).toBe(
        'admin_requires_account',
      );
    });

    it('no deja a la familia sin un admin activo con cuenta', () => {
      expect(checkMemberChange(family(), 'Ana', { role: 'adult' })).toBe('last_admin');
      expect(checkMemberChange(family(), 'Ana', { active: false })).toBe('last_admin');
    });

    it('el último admin puede irse si antes hay otro', () => {
      const members = family().map((m) => (m.id === 'Beto' ? { ...m, role: 'admin' as const } : m));
      expect(checkMemberChange(members, 'Ana', { active: false })).toBeNull();
    });

    it('un admin dado de baja no cuenta como admin', () => {
      const members = [
        ...family(),
        member('Carla', 'admin', 4, { userId: 'u-carla', active: false }),
      ];
      expect(checkMemberChange(members, 'Ana', { role: 'adult' })).toBe('last_admin');
    });
  });
});
