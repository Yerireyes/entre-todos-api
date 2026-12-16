import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import type { PeriodBounds, TaskLogStatus } from '../../../domain/index.js';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { members, pointAdjustments, taskLogs } from '../../../infrastructure/database/schema.js';
import { PeriodPointsReader, type PeriodPoints } from '../application/task-logs.ports.js';

/** Lee los puntos de un periodo con los mismos criterios que el cierre del worker. */
@Injectable()
export class DrizzlePeriodPointsReader extends PeriodPointsReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async load(familyId: string, period: PeriodBounds): Promise<PeriodPoints> {
    const [memberRows, approved, adjustments, pending] = await Promise.all([
      this.db
        .select({
          memberId: members.id,
          role: members.role,
          capacityPercent: members.capacityPercent,
          targetPoints: members.targetPoints,
          createdAt: members.createdAt,
        })
        .from(members)
        .where(
          and(
            eq(members.familyId, familyId),
            eq(members.active, true),
            lt(members.createdAt, period.end),
          ),
        ),
      this.logPoints(familyId, period, 'approved'),
      this.db
        .select({
          memberId: pointAdjustments.memberId,
          points: sql<number>`coalesce(sum(${pointAdjustments.points}), 0)`.mapWith(Number),
        })
        .from(pointAdjustments)
        .where(
          and(
            eq(pointAdjustments.familyId, familyId),
            gte(pointAdjustments.effectiveAt, period.start),
            lt(pointAdjustments.effectiveAt, period.end),
          ),
        )
        .groupBy(pointAdjustments.memberId),
      this.logPoints(familyId, period, 'pending'),
    ]);
    return { members: memberRows, earned: [...approved, ...adjustments], pending };
  }

  private logPoints(familyId: string, period: PeriodBounds, status: TaskLogStatus) {
    return this.db
      .select({
        memberId: taskLogs.doneByMemberId,
        points: sql<number>`coalesce(sum(${taskLogs.pointsAwarded}), 0)`.mapWith(Number),
      })
      .from(taskLogs)
      .where(
        and(
          eq(taskLogs.familyId, familyId),
          eq(taskLogs.status, status),
          gte(taskLogs.doneAt, period.start),
          lt(taskLogs.doneAt, period.end),
        ),
      )
      .groupBy(taskLogs.doneByMemberId);
  }
}
