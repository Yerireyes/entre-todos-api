import { MEMBER_ROLES, type MemberRole } from './enums.js';

/** Capacidad de un adulto: la referencia con la que se reparte la meta familiar. */
export const FULL_CAPACITY_PERCENT = 100;

/** Capacidad con la que empieza cada rol si no se indica otra (editable después). */
export const DEFAULT_CAPACITY_BY_ROLE: Record<MemberRole, number> = {
  admin: FULL_CAPACITY_PERCENT,
  adult: FULL_CAPACITY_PERCENT,
  child: 40,
};

/** Roles con los que se puede dar de alta a un miembro sin cuenta. */
export const ROLES_WITHOUT_ACCOUNT = ['adult', 'child'] as const satisfies readonly MemberRole[];

/** Quien crea una familia la administra y aporta como un adulto. */
export const FOUNDER_DEFAULTS = {
  role: 'admin',
  capacityPercent: FULL_CAPACITY_PERCENT,
} as const satisfies { role: MemberRole; capacityPercent: number };

/** Paleta con la que se distingue a cada miembro en gráficos y listas. */
export const MEMBER_COLORS = [
  '#2a9d8f',
  '#e76f51',
  '#8e7dbe',
  '#f4a261',
  '#457b9d',
  '#e9c46a',
  '#d62828',
  '#6a994e',
] as const;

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
export function compareMembers(
  a: Pick<MemberLike, 'role' | 'createdAt'>,
  b: Pick<MemberLike, 'role' | 'createdAt'>,
): number {
  const byRole = MEMBER_ROLES.indexOf(a.role) - MEMBER_ROLES.indexOf(b.role);
  return byRole !== 0 ? byRole : a.createdAt.getTime() - b.createdAt.getTime();
}

/**
 * Primer color de la paleta que aún no usa ningún miembro activo. Si están todos ocupados,
 * se repite el menos usado, empezando por el principio de la paleta.
 */
export function pickMemberColor(usedColors: ReadonlyArray<string | null>): string {
  const uses = new Map<string, number>(MEMBER_COLORS.map((color) => [color, 0]));
  for (const color of usedColors) {
    const key = color?.toLowerCase();
    if (key && uses.has(key)) uses.set(key, uses.get(key)! + 1);
  }
  const fewest = Math.min(...uses.values());
  return MEMBER_COLORS.find((color) => uses.get(color) === fewest)!;
}

/** Cambios de un miembro que afectan a quién administra la familia. */
export interface MemberRoleChange {
  role?: MemberRole;
  active?: boolean;
}

export type MemberChangeViolation = 'admin_requires_account' | 'last_admin';

/**
 * Comprueba que un cambio respete las reglas de administración:
 * - un miembro sin cuenta no puede ser admin (no podría entrar a administrar);
 * - la familia siempre conserva al menos un admin activo con cuenta.
 *
 * Devuelve la regla incumplida, o `null` si el cambio es válido.
 */
export function checkMemberChange<M extends MemberLike & { id: string }>(
  members: readonly M[],
  memberId: string,
  change: MemberRoleChange,
): MemberChangeViolation | null {
  const target = members.find((member) => member.id === memberId);
  if (!target) return null;

  const after = { ...target, ...definedOnly(change) };
  if (after.role === 'admin' && after.userId === null) return 'admin_requires_account';

  const isManagingAdmin = (m: MemberLike) => m.active && m.role === 'admin' && m.userId !== null;
  const remaining = members.map((member) => (member.id === memberId ? after : member));
  return remaining.some(isManagingAdmin) ? null : 'last_admin';
}

function definedOnly(change: MemberRoleChange): MemberRoleChange {
  return Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
}
