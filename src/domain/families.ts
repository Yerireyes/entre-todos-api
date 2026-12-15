import { MEMBER_ROLES, type MemberRole } from './enums.js';

/** Capacidad de un adulto: la referencia con la que se reparte la meta familiar. */
export const FULL_CAPACITY_PERCENT = 100;

/** Quien crea una familia la administra y aporta como un adulto. */
export const FOUNDER_DEFAULTS = {
  role: 'admin',
  capacityPercent: FULL_CAPACITY_PERCENT,
} as const satisfies { role: MemberRole; capacityPercent: number };

interface MemberLike {
  userId: string | null;
  role: MemberRole;
  active: boolean;
  createdAt: Date;
}

/**
 * El miembro con el que un usuario actúa dentro de una familia. Un miembro dado de baja ya no
 * da acceso, aunque siga enlazado a la cuenta.
 */
export function memberOfUser<M extends MemberLike>(
  members: readonly M[],
  userId: string,
): M | null {
  return members.find((member) => member.active && member.userId === userId) ?? null;
}

/** Orden de presentación: admins, adultos y niños; dentro de cada rol, por antigüedad. */
export function compareMembers(a: MemberLike, b: MemberLike): number {
  const byRole = MEMBER_ROLES.indexOf(a.role) - MEMBER_ROLES.indexOf(b.role);
  return byRole !== 0 ? byRole : a.createdAt.getTime() - b.createdAt.getTime();
}
