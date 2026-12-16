import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import type { PeriodBounds } from '../../../domain/index.js';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import {
  members,
  penalties,
  penaltyAssignments,
  periodResults,
} from '../../../infrastructure/database/schema.js';
import {
  ClosedPeriodsReader,
  type MemberResultRecord,
} from '../application/closed-periods.ports.js';

@Injectable()
export class DrizzleClosedPeriodsReader extends ClosedPeriodsReader {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  listPeriods(familyId: string, before: Date | null, limit: number): Promise<PeriodBounds[]> {
    // Usa el índice (family_id, period_start). El inicio lo escribe el worker desde JS, con
    // milisegundos: compararlo con el del cursor es exacto.
    return this.db
      .selectDistinct({ start: periodResults.periodStart, end: periodResults.periodEnd })
      .from(periodResults)
      .where(
        and(
          eq(periodResults.familyId, familyId),
          before ? lt(periodResults.periodStart, before) : undefined,
        ),
      )
      .orderBy(desc(periodResults.periodStart))
      .limit(limit);
  }

  async listResults(familyId: string, periodStarts: Date[]): Promise<MemberResultRecord[]> {
    const results = await this.db
      .select({
        id: periodResults.id,
        periodStart: periodResults.periodStart,
        memberId: periodResults.memberId,
        role: members.role,
        createdAt: members.createdAt,
        targetPoints: periodResults.targetPoints,
        earnedPoints: periodResults.earnedPoints,
        met: periodResults.met,
      })
      .from(periodResults)
      .innerJoin(members, eq(members.id, periodResults.memberId))
      .where(
        and(eq(periodResults.familyId, familyId), inArray(periodResults.periodStart, periodStarts)),
      );
    if (results.length === 0) return [];

    const assigned = await this.db
      .select({
        resultId: penaltyAssignments.periodResultId,
        id: penaltyAssignments.id,
        name: penalties.name,
        status: penaltyAssignments.status,
      })
      .from(penaltyAssignments)
      .innerJoin(penalties, eq(penalties.id, penaltyAssignments.penaltyId))
      .where(
        and(
          eq(penaltyAssignments.familyId, familyId),
          inArray(
            penaltyAssignments.periodResultId,
            results.map((result) => result.id),
          ),
        ),
      )
      .orderBy(asc(penaltyAssignments.createdAt), asc(penaltyAssignments.id));

    return results.map(({ id, ...result }) => ({
      ...result,
      penalties: assigned
        .filter((penalty) => penalty.resultId === id)
        .map(({ id: penaltyId, name, status }) => ({ id: penaltyId, name, status })),
    }));
  }
}
