/**
 * Invitaciones: la forma en que una persona reclama, con su cuenta, un miembro que se creó sin
 * ella (p. ej. un niño que ya tiene historial). El miembro no se mueve: solo se le enlaza la
 * cuenta, así conserva todos sus registros (ver docs/adr/0002).
 */

/** Una invitación vale 7 días. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function inviteExpiresAt(now: Date): Date {
  return new Date(now.getTime() + INVITE_TTL_MS);
}

interface InvitableMember {
  userId: string | null;
  active: boolean;
}

export type InviteCreationViolation = 'member_has_account' | 'member_inactive';

/** Solo se invita a un miembro activo que todavía no tiene cuenta. */
export function checkCanInvite(member: InvitableMember): InviteCreationViolation | null {
  if (member.userId !== null) return 'member_has_account';
  if (!member.active) return 'member_inactive';
  return null;
}

export interface InviteState {
  expiresAt: Date;
  acceptedAt: Date | null;
  member: InvitableMember;
}

export type InviteViolation =
  /** El miembro se dio de baja después de invitarlo: la invitación deja de servir. */
  | 'invite_not_found'
  | 'invite_expired'
  /** Ya se aceptó, o el miembro ya tiene cuenta por otra vía. */
  | 'invite_already_used'
  /** Quien acepta ya tiene un miembro en esa familia. */
  | 'already_member';

/**
 * Comprueba si una invitación se puede ver o aceptar ahora. `userAlreadyInFamily` solo se pasa
 * al aceptar: indica si la cuenta ya tiene un miembro (activo o no) en esa familia.
 */
export function checkInvite(
  invite: InviteState,
  now: Date,
  userAlreadyInFamily = false,
): InviteViolation | null {
  if (invite.acceptedAt !== null || invite.member.userId !== null) return 'invite_already_used';
  if (!invite.member.active) return 'invite_not_found';
  if (invite.expiresAt.getTime() <= now.getTime()) return 'invite_expired';
  if (userAlreadyInFamily) return 'already_member';
  return null;
}
