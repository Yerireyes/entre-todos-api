import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { WeekStartsOn } from '../../../domain/index.js';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { fromStoredPendingChange } from '../../../infrastructure/database/pending-period-change.js';
import { families, members } from '../../../infrastructure/database/schema.js';
import { FamilyContextReader, type FamilyContext } from '../application/task-logs.ports.js';

@Injectable()
export class DrizzleFamilyContextReader extends FamilyContextReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async find(familyId: string, userId: string): Promise<FamilyContext | null> {
    // Un miembro dado de baja ya no da acceso, aunque siga enlazado a la cuenta.
    const [row] = await this.db
      .select({
        memberId: members.id,
        role: members.role,
        settings: families.settings,
        targetPoints: families.targetPoints,
        periodType: families.periodType,
        timezone: families.timezone,
        weekStartsOn: families.weekStartsOn,
        periodAnchor: families.periodAnchor,
        periodsSince: families.periodsSince,
        pendingChange: families.pendingChange,
        createdAt: families.createdAt,
      })
      .from(members)
      .innerJoin(families, eq(families.id, members.familyId))
      .where(
        and(eq(members.familyId, familyId), eq(members.userId, userId), eq(members.active, true)),
      )
      .limit(1);
    if (!row) return null;
    const { memberId, role, ...family } = row;
    return {
      ...family,
      weekStartsOn: family.weekStartsOn as WeekStartsOn,
      pendingChange: fromStoredPendingChange(family.pendingChange),
      actor: { memberId, role },
    };
  }
}
