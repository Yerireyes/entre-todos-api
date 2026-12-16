import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../infrastructure/database/errors.js';
import { asSystem } from '../../../infrastructure/database/request-context.js';
import { families, memberInvites, members } from '../../../infrastructure/database/schema.js';
import {
  InvitesRepository,
  UserAlreadyInFamilyError,
  type InviteAcceptanceGuard,
  type InviteRecord,
  type NewInvite,
} from '../application/ports.js';

const inviteColumns = {
  id: memberInvites.id,
  expiresAt: memberInvites.expiresAt,
  acceptedAt: memberInvites.acceptedAt,
  familyId: families.id,
  familyName: families.name,
  member: {
    id: members.id,
    userId: members.userId,
    active: members.active,
    displayName: members.displayName,
  },
};

@Injectable()
export class DrizzleInvitesRepository extends InvitesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async replacePending(invite: NewInvite): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Las aceptadas se conservan como historial; las pendientes dejan de valer.
      await tx
        .delete(memberInvites)
        .where(and(eq(memberInvites.memberId, invite.memberId), isNull(memberInvites.acceptedAt)));
      await tx.insert(memberInvites).values(invite);
    });
  }

  /**
   * Sin RLS: quien abre una invitación todavía no es miembro de esa familia. El token (256 bits,
   * solo se guarda su hash) es la credencial que da acceso a esta única invitación.
   */
  async findByTokenHash(tokenHash: string): Promise<InviteRecord | null> {
    const [invite] = await asSystem(this.db, (tx) =>
      tx
        .select(inviteColumns)
        .from(memberInvites)
        .innerJoin(members, eq(members.id, memberInvites.memberId))
        .innerJoin(families, eq(families.id, members.familyId))
        .where(eq(memberInvites.tokenHash, tokenHash))
        .limit(1),
    );
    return invite ?? null;
  }

  accept(
    inviteId: string,
    userId: string,
    now: Date,
    guard: InviteAcceptanceGuard,
  ): Promise<{ familyId: string } | null> {
    // Sin RLS, por lo mismo que `findByTokenHash`: quien acepta aún no es miembro. El servicio
    // ya comprobó el token; aquí solo se usa el id de esa invitación.
    return asSystem(this.db, async (tx) => {
      // Bloquea la invitación y su miembro: otra aceptación simultánea espera aquí y, al
      // seguir, ve la invitación ya usada.
      const [invite] = await tx
        .select(inviteColumns)
        .from(memberInvites)
        .innerJoin(members, eq(members.id, memberInvites.memberId))
        .innerJoin(families, eq(families.id, members.familyId))
        .where(eq(memberInvites.id, inviteId))
        .for('update', { of: [memberInvites, members] });
      if (!invite) return null;

      const [existing] = await tx
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.familyId, invite.familyId), eq(members.userId, userId)))
        .limit(1);
      guard({ ...invite, userAlreadyInFamily: existing !== undefined });

      try {
        await tx.update(members).set({ userId }).where(eq(members.id, invite.member.id));
      } catch (error) {
        // Última defensa: la restricción única (familia, usuario) de la BD.
        if (isUniqueViolation(error)) throw new UserAlreadyInFamilyError();
        throw error;
      }
      await tx
        .update(memberInvites)
        .set({ acceptedAt: now, acceptedByUserId: userId })
        .where(eq(memberInvites.id, inviteId));
      return { familyId: invite.familyId };
    });
  }
}
