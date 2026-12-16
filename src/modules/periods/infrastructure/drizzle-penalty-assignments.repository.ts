import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { PageCursor } from '../../../contracts/index.js';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import {
  penaltyAssignments,
  penaltyRules,
  penalties,
  periodResults,
} from '../../../infrastructure/database/schema.js';
import {
  PenaltyAssignmentsRepository,
  type PenaltyAssignmentFilter,
  type PenaltyAssignmentRecord,
  type PenaltyResolutionChange,
  type PenaltyResolutionGuard,
} from '../application/penalties.ports.js';

/**
 * `created_at` lo pone Postgres con microsegundos, pero el cursor viaja con los milisegundos de
 * JS: ordenar y comparar por el valor truncado evita repetir filas entre páginas.
 */
const createdAtMs = sql`date_trunc('milliseconds', ${penaltyAssignments.createdAt})`;

const columns = {
  id: penaltyAssignments.id,
  memberId: penaltyAssignments.memberId,
  penaltyId: penalties.id,
  penaltyName: penalties.name,
  penaltyDescription: penalties.description,
  ruleName: penaltyRules.name,
  periodStart: periodResults.periodStart,
  periodEnd: periodResults.periodEnd,
  status: penaltyAssignments.status,
  dueAt: penaltyAssignments.dueAt,
  resolvedAt: penaltyAssignments.resolvedAt,
  resolvedByMemberId: penaltyAssignments.resolvedByMemberId,
  note: penaltyAssignments.note,
  createdAt: penaltyAssignments.createdAt,
};

/** Penitencias asignadas con su penitencia, la regla y el periodo que las originó. */
function selectAssignments(db: DbExecutor) {
  return db
    .select(columns)
    .from(penaltyAssignments)
    .innerJoin(penalties, eq(penalties.id, penaltyAssignments.penaltyId))
    .leftJoin(penaltyRules, eq(penaltyRules.id, penaltyAssignments.ruleId))
    .leftJoin(periodResults, eq(periodResults.id, penaltyAssignments.periodResultId));
}
type Row = Awaited<ReturnType<typeof selectAssignments>>[number];

@Injectable()
export class DrizzlePenaltyAssignmentsRepository extends PenaltyAssignmentsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  async list(
    familyId: string,
    filter: PenaltyAssignmentFilter,
    after: PageCursor | null,
    limit: number,
  ): Promise<PenaltyAssignmentRecord[]> {
    const conditions: Array<SQL | undefined> = [
      eq(penaltyAssignments.familyId, familyId),
      filter.status ? eq(penaltyAssignments.status, filter.status) : undefined,
      filter.memberId ? eq(penaltyAssignments.memberId, filter.memberId) : undefined,
      after
        ? sql`(${createdAtMs}, ${penaltyAssignments.id}) < (${after.at.toISOString()}::timestamptz, ${after.id}::uuid)`
        : undefined,
    ];
    const rows = await selectAssignments(this.db)
      .where(and(...conditions))
      .orderBy(desc(createdAtMs), desc(penaltyAssignments.id))
      .limit(limit);
    return rows.map(toRecord);
  }

  resolve(
    familyId: string,
    assignmentId: string,
    guard: PenaltyResolutionGuard,
    change: PenaltyResolutionChange,
  ): Promise<PenaltyAssignmentRecord | null> {
    return this.db.transaction(async (tx) => {
      const byId = and(
        eq(penaltyAssignments.id, assignmentId),
        eq(penaltyAssignments.familyId, familyId),
      );
      // Una segunda resolución simultánea espera aquí y, al seguir, la ve ya resuelta.
      const [current] = await tx
        .select({ memberId: penaltyAssignments.memberId, status: penaltyAssignments.status })
        .from(penaltyAssignments)
        .where(byId)
        .for('update');
      if (!current) return null;

      guard(current);

      await tx.update(penaltyAssignments).set(change).where(byId);
      const [row] = await selectAssignments(tx).where(byId).limit(1);
      return row ? toRecord(row) : null;
    });
  }
}

function toRecord(row: Row): PenaltyAssignmentRecord {
  return {
    id: row.id,
    memberId: row.memberId,
    penalty: { id: row.penaltyId, name: row.penaltyName, description: row.penaltyDescription },
    ruleName: row.ruleName,
    period:
      row.periodStart && row.periodEnd ? { start: row.periodStart, end: row.periodEnd } : null,
    status: row.status,
    dueAt: row.dueAt,
    resolvedAt: row.resolvedAt,
    resolvedByMemberId: row.resolvedByMemberId,
    note: row.note,
    createdAt: row.createdAt,
  };
}
