import { FamilyNotFoundError } from '../../../application/errors.js';
import type { FamilyContext, FamilyContextReader } from './task-logs.ports.js';

/**
 * La familia vista por el usuario, si es uno de sus miembros activos.
 * @throws FamilyNotFoundError si no existe o el usuario no es miembro activo (404).
 */
export async function requireFamilyContext(
  families: FamilyContextReader,
  userId: string,
  familyId: string,
): Promise<FamilyContext> {
  const family = await families.find(familyId, userId);
  if (!family) throw new FamilyNotFoundError();
  return family;
}
