import { Inject, Injectable } from '@nestjs/common';
import {
  families,
  members,
  penalties,
  penaltyAssignments,
  penaltyRules,
  periodResults,
  pointAdjustments,
  taskLogs,
} from '../../../infrastructure/database/schema.js';
import type { Database } from '../../../infrastructure/database/client.js';
import type { AppliedPeriodChange, PeriodBounds, WeekStartsOn } from '../../../domain/index.js';
import { and, asc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { fromStoredPendingChange } from '../../../infrastructure/database/pending-period-change.js';
import {
  PeriodsRepository,
  type ClosureSaved,
  type FamilyPeriodSettings,
  type PastPeriodResult,
  type PeriodClosure,
  type PeriodContext,
} from '../application/periods.repository.js';

@Injectable()
export class DrizzlePeriodsRepository extends PeriodsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  // TODO(escala): paginar por cursor cuando haya miles de familias, o encolar un job por familia.
  async listFamilies(): Promise<FamilyPeriodSettings[]> {
    const rows = await this.db
      .select({
        id: families.id,
        timezone: families.timezone,
        weekStartsOn: families.weekStartsOn,
        periodType: families.periodType,
        periodAnchor: families.periodAnchor,
        periodsSince: families.periodsSince,
        pendingChange: families.pendingChange,
        targetPoints: families.targetPoints,
        createdAt: families.createdAt,
      })
      .from(families);
    return rows.map((row) => ({
      ...row,
      weekStartsOn: row.weekStartsOn as WeekStartsOn,
      pendingChange: fromStoredPendingChange(row.pendingChange),
    }));
  }

  async applyPendingChange(
    familyId: string,
    effectiveFrom: Date,
    applied: AppliedPeriodChange,
  ): Promise<void> {
    await this.db
      .update(families)
      .set({ ...applied, pendingChange: null })
      .where(
        and(
          eq(families.id, familyId),
          sql`(${families.pendingChange} ->> 'effectiveFrom') = ${effectiveFrom.toISOString()}`,
        ),
      );
  }

  async loadContext(
    familyId: string,
    period: PeriodBounds,
    historyLength: number,
  ): Promise<PeriodContext> {
    const [closed] = await this.db
      .select({ id: periodResults.id })
      .from(periodResults)
      .where(and(eq(periodResults.familyId, familyId), eq(periodResults.periodStart, period.start)))
      .limit(1);
    if (closed) {
      return {
        alreadyClosed: true,
        members: [],
        earned: [],
        rules: [],
        activePenaltyIds: [],
        history: new Map(),
      };
    }

    const [memberRows, logPoints, adjustmentPoints, ruleRows, penaltyRows, history] =
      await Promise.all([
        this.db
          .select({
            memberId: members.id,
            capacityPercent: members.capacityPercent,
            targetPoints: members.targetPoints,
          })
          .from(members)
          .where(
            and(
              eq(members.familyId, familyId),
              eq(members.active, true),
              lt(members.createdAt, period.end),
            ),
          ),
        this.db
          .select({
            memberId: taskLogs.doneByMemberId,
            points: sql<number>`coalesce(sum(${taskLogs.pointsAwarded}), 0)`.mapWith(Number),
          })
          .from(taskLogs)
          .where(
            and(
              eq(taskLogs.familyId, familyId),
              eq(taskLogs.status, 'approved'),
              gte(taskLogs.doneAt, period.start),
              lt(taskLogs.doneAt, period.end),
            ),
          )
          .groupBy(taskLogs.doneByMemberId),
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
        this.db
          .select({
            id: penaltyRules.id,
            mode: penaltyRules.mode,
            missesRequired: penaltyRules.missesRequired,
            windowPeriods: penaltyRules.windowPeriods,
            penaltyId: penaltyRules.penaltyId,
          })
          .from(penaltyRules)
          .where(and(eq(penaltyRules.familyId, familyId), eq(penaltyRules.active, true))),
        this.db
          .select({ id: penalties.id })
          .from(penalties)
          .where(and(eq(penalties.familyId, familyId), eq(penalties.active, true))),
        this.loadHistory(familyId, period.start, historyLength),
      ]);

    return {
      alreadyClosed: false,
      members: memberRows,
      earned: [...logPoints, ...adjustmentPoints],
      rules: ruleRows,
      activePenaltyIds: penaltyRows.map((row) => row.id),
      history,
    };
  }

  /** Últimos `limit` resultados de cada miembro antes de `before`, con las reglas ya disparadas. */
  private async loadHistory(
    familyId: string,
    before: Date,
    limit: number,
  ): Promise<Map<string, PastPeriodResult[]>> {
    const ranked = this.db
      .select({
        id: periodResults.id,
        memberId: periodResults.memberId,
        met: periodResults.met,
        periodStart: periodResults.periodStart,
        rank: sql<number>`row_number() over (partition by ${periodResults.memberId} order by ${periodResults.periodStart} desc)`.as(
          'rank',
        ),
      })
      .from(periodResults)
      .where(and(eq(periodResults.familyId, familyId), lt(periodResults.periodStart, before)))
      .as('ranked');

    const rows = await this.db
      .select()
      .from(ranked)
      .where(lte(ranked.rank, limit))
      .orderBy(asc(ranked.periodStart));

    const triggered =
      rows.length === 0
        ? []
        : await this.db
            .select({
              periodResultId: penaltyAssignments.periodResultId,
              ruleId: penaltyAssignments.ruleId,
            })
            .from(penaltyAssignments)
            .where(
              inArray(
                penaltyAssignments.periodResultId,
                rows.map((row) => row.id),
              ),
            );

    const history = new Map<string, PastPeriodResult[]>();
    for (const row of rows) {
      const triggeredRuleIds = triggered
        .filter((t) => t.periodResultId === row.id && t.ruleId !== null)
        .map((t) => t.ruleId as string);
      const list = history.get(row.memberId) ?? [];
      list.push({ met: row.met, triggeredRuleIds });
      history.set(row.memberId, list);
    }
    return history;
  }

  async saveClosure({
    familyId,
    period,
    outcomes,
    penalties: toAssign,
  }: PeriodClosure): Promise<ClosureSaved> {
    if (outcomes.length === 0) return { resultsSaved: 0, penaltiesAssigned: 0 };

    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(periodResults)
        .values(
          outcomes.map((outcome) => ({
            familyId,
            memberId: outcome.memberId,
            periodStart: period.start,
            periodEnd: period.end,
            targetPoints: outcome.targetPoints,
            earnedPoints: outcome.earnedPoints,
            met: outcome.met,
          })),
        )
        // Si otro proceso ya cerró este periodo, no se duplica nada.
        .onConflictDoNothing({ target: [periodResults.memberId, periodResults.periodStart] })
        .returning({ id: periodResults.id, memberId: periodResults.memberId });

      const resultIdByMember = new Map(inserted.map((row) => [row.memberId, row.id]));
      const assignments = toAssign.flatMap((penalty) => {
        const periodResultId = resultIdByMember.get(penalty.memberId);
        return periodResultId ? [{ familyId, periodResultId, ...penalty }] : [];
      });
      if (assignments.length > 0) {
        await tx.insert(penaltyAssignments).values(assignments).onConflictDoNothing();
      }
      return { resultsSaved: inserted.length, penaltiesAssigned: assignments.length };
    });
  }
}
