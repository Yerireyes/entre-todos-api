import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PageCursor } from '../../../contracts/index.js';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { members, pointAdjustments } from '../../../infrastructure/database/schema.js';
import {
  PointAdjustmentsRepository,
  type NewPointAdjustment,
  type PointAdjustmentRecord,
} from '../application/point-adjustments.ports.js';

const adjustmentColumns = {
  id: pointAdjustments.id,
  memberId: pointAdjustments.memberId,
  points: pointAdjustments.points,
  reason: pointAdjustments.reason,
  effectiveAt: pointAdjustments.effectiveAt,
  createdByMemberId: pointAdjustments.createdByMemberId,
  createdAt: pointAdjustments.createdAt,
};

@Injectable()
export class DrizzlePointAdjustmentsRepository extends PointAdjustmentsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async findMember(familyId: string, memberId: string) {
    const [row] = await this.db
      .select({ active: members.active })
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.familyId, familyId)))
      .limit(1);
    return row ?? null;
  }

  async create(familyId: string, adjustment: NewPointAdjustment): Promise<PointAdjustmentRecord> {
    const [created] = await this.db
      .insert(pointAdjustments)
      .values({ ...adjustment, familyId })
      .returning(adjustmentColumns);
    return created!;
  }

  list(
    familyId: string,
    filter: { memberId?: string },
    after: PageCursor | null,
    limit: number,
  ): Promise<PointAdjustmentRecord[]> {
    // `effectiveAt` lo pone el servicio desde JS, con milisegundos: el cursor compara exacto.
    return this.db
      .select(adjustmentColumns)
      .from(pointAdjustments)
      .where(
        and(
          eq(pointAdjustments.familyId, familyId),
          filter.memberId ? eq(pointAdjustments.memberId, filter.memberId) : undefined,
          after
            ? sql`(${pointAdjustments.effectiveAt}, ${pointAdjustments.id}) < (${after.at.toISOString()}::timestamptz, ${after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(pointAdjustments.effectiveAt), desc(pointAdjustments.id))
      .limit(limit);
  }
}
