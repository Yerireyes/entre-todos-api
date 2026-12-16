import { Injectable } from '@nestjs/common';
import {
  type BusinessError,
  FamilyNotFoundError,
  MemberNotFoundError,
} from '../../../application/errors.js';
import type { Family, InvitePreview, MemberInvite } from '../../../contracts/index.js';
import {
  checkCanInvite,
  checkInvite,
  inviteExpiresAt,
  type InviteCreationViolation,
  type InviteViolation,
} from '../../../domain/index.js';
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from '../../../infrastructure/security/opaque-token.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import {
  AccountNotFoundError,
  AlreadyMemberError,
  InviteAlreadyUsedError,
  InviteExpiredError,
  InviteNotFoundError,
  MemberHasAccountError,
  MemberInactiveError,
} from './families.errors.js';
import { requireFamilyAdmin } from './family-access.js';
import { toFamily } from './family-mappers.js';
import {
  AccountsReader,
  FamiliesRepository,
  InvitesRepository,
  UserAlreadyInFamilyError,
  type InviteRecord,
} from './ports.js';

/**
 * Invitaciones para que una persona reclame con su cuenta un miembro creado sin ella. El
 * miembro no cambia de id: conserva todo su historial.
 */
@Injectable()
export class InvitesService {
  constructor(
    private readonly invites: InvitesRepository,
    private readonly families: FamiliesRepository,
    private readonly accounts: AccountsReader,
    private readonly clock: Clock,
  ) {}

  /**
   * Crea una invitación para un miembro sin cuenta. Solo para admins. El token se devuelve una
   * única vez; cualquier invitación anterior de ese miembro deja de valer.
   */
  async create(userId: string, familyId: string, memberId: string): Promise<MemberInvite> {
    const { family, actor } = await requireFamilyAdmin(this.families, userId, familyId);
    const member = family.members.find((m) => m.id === memberId);
    if (!member) throw new MemberNotFoundError();
    const violation = checkCanInvite(member);
    if (violation) throw creationError(violation);

    const { token, hash } = generateOpaqueToken();
    const expiresAt = inviteExpiresAt(this.clock.now());
    await this.invites.replacePending({
      memberId,
      tokenHash: hash,
      expiresAt,
      createdByMemberId: actor.id,
    });
    return { memberId, token, expiresAt: expiresAt.toISOString() };
  }

  /** A qué familia y a qué perfil invita un token, antes de aceptarlo. No requiere sesión. */
  async preview(token: string): Promise<InvitePreview> {
    const invite = await this.validInvite(token);
    return {
      familyName: invite.familyName,
      memberDisplayName: invite.member.displayName,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  /** Enlaza la cuenta al miembro invitado y devuelve la familia a la que acaba de unirse. */
  async accept(userId: string, token: string): Promise<Family> {
    if ((await this.accounts.findName(userId)) === null) throw new AccountNotFoundError();
    const invite = await this.validInvite(token);
    const now = this.clock.now();

    let accepted: { familyId: string } | null;
    try {
      accepted = await this.invites.accept(invite.id, userId, now, (state) => {
        // Otra vez, con las filas bloqueadas: pudo aceptarse o darse de baja en el intervalo.
        const violation = checkInvite(state, now, state.userAlreadyInFamily);
        if (violation) throw inviteError(violation);
      });
    } catch (error) {
      if (error instanceof UserAlreadyInFamilyError) throw new AlreadyMemberError();
      throw error;
    }
    if (!accepted) throw new InviteNotFoundError();

    const family = await this.families.findWithMembers(accepted.familyId);
    if (!family) throw new FamilyNotFoundError();
    return toFamily(family, userId);
  }

  private async validInvite(token: string): Promise<InviteRecord> {
    const invite = await this.invites.findByTokenHash(hashOpaqueToken(token));
    if (!invite) throw new InviteNotFoundError();
    const violation = checkInvite(invite, this.clock.now());
    if (violation) throw inviteError(violation);
    return invite;
  }
}

function creationError(violation: InviteCreationViolation): BusinessError {
  return violation === 'member_has_account'
    ? new MemberHasAccountError()
    : new MemberInactiveError();
}

function inviteError(violation: InviteViolation): BusinessError {
  switch (violation) {
    case 'invite_not_found':
      return new InviteNotFoundError();
    case 'invite_expired':
      return new InviteExpiredError();
    case 'invite_already_used':
      return new InviteAlreadyUsedError();
    case 'already_member':
      return new AlreadyMemberError();
  }
}
