import { FamilyNotFoundError } from '../../../application/errors.js';
import { canManageFamily, memberOfUser } from '../../../domain/index.js';
import { NotFamilyAdminError } from './families.errors.js';
import type { FamiliesRepository, FamilyWithMembers, MemberRecord } from './ports.js';

/**
 * La familia y el miembro con el que actúa el usuario, si es uno de sus admins.
 * @throws FamilyNotFoundError si no existe o el usuario no es miembro activo (404).
 * @throws NotFamilyAdminError si es miembro pero no admin (403).
 */
export async function requireFamilyAdmin(
  families: FamiliesRepository,
  userId: string,
  familyId: string,
): Promise<{ family: FamilyWithMembers; actor: MemberRecord }> {
  const family = await families.findWithMembers(familyId);
  const actor = family && memberOfUser(family.members, userId);
  if (!family || !actor) throw new FamilyNotFoundError();
  assertCanManage(actor);
  return { family, actor };
}

/** Comprueba que el miembro pueda gestionar la familia. `null` = ya no es miembro activo. */
export function assertCanManage(actor: MemberRecord | null): void {
  if (!actor) throw new FamilyNotFoundError();
  if (!canManageFamily({ memberId: actor.id, role: actor.role })) throw new NotFamilyAdminError();
}
