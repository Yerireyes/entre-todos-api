import { describe, expect, it } from 'vitest';
import type { MemberRole } from './enums.js';
import { compareMembers, memberOfUser } from './families.js';

const member = (
  name: string,
  role: MemberRole,
  day: number,
  extra: { userId?: string | null; active?: boolean } = {},
) => ({
  name,
  role,
  userId: extra.userId ?? null,
  active: extra.active ?? true,
  createdAt: new Date(Date.UTC(2026, 11, day)),
});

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
});
