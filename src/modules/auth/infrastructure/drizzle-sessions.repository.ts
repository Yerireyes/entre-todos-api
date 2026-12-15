import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { sessions } from '../../../infrastructure/database/schema.js';
import { SessionsRepository, type NewSession, type SessionRecord } from '../application/ports.js';

@Injectable()
export class DrizzleSessionsRepository extends SessionsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async create(session: NewSession): Promise<{ id: string }> {
    const [created] = await this.db.insert(sessions).values(session).returning({ id: sessions.id });
    return created!;
  }

  async findByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const [session] = await this.db
      .select({
        id: sessions.id,
        userId: sessions.userId,
        expiresAt: sessions.expiresAt,
        revokedAt: sessions.revokedAt,
        replacedById: sessions.replacedById,
      })
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);
    return session ?? null;
  }

  rotate(previousId: string, next: NewSession, now: Date): Promise<{ id: string } | null> {
    return this.db.transaction(async (tx) => {
      // La condición `revoked_at IS NULL` hace de cerrojo: si dos peticiones rotan el mismo
      // token a la vez, solo una actualiza la fila y la otra recibe `null`.
      const [revoked] = await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.id, previousId), isNull(sessions.revokedAt)))
        .returning({ id: sessions.id });
      if (!revoked) return null;

      const [created] = await tx.insert(sessions).values(next).returning({ id: sessions.id });
      await tx
        .update(sessions)
        .set({ replacedById: created!.id })
        .where(eq(sessions.id, previousId));
      return created!;
    });
  }

  async revoke(id: string, now: Date): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.id, id), isNull(sessions.revokedAt)));
  }

  async revokeAllForUser(userId: string, now: Date): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }
}
