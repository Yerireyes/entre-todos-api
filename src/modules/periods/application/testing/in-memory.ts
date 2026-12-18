/**
 * Dobles en memoria de los puertos de registros y progreso, para los tests unitarios.
 * Esta carpeta no entra en el build (tsconfig.build.json la excluye).
 */
import { randomUUID } from 'node:crypto';
import type { PageCursor } from '../../../../contracts/index.js';
import type { PenaltyRuleShape, PeriodBounds } from '../../../../domain/index.js';
import { ClosedPeriodsReader, type MemberResultRecord } from '../closed-periods.ports.js';
import { Clock } from '../../../../infrastructure/time/clock.js';
import {
  PenaltyAssignmentsRepository,
  type PenaltyAssignmentFilter,
  type PenaltyAssignmentRecord,
  type PenaltyResolutionChange,
  type PenaltyResolutionGuard,
} from '../penalties.ports.js';
import {
  DuplicatePenaltyNameError,
  PenaltyCatalogRepository,
  type NewPenalty,
  type NewPenaltyRule,
  type PenaltyPatch,
  type PenaltyRecord,
  type PenaltyRulePatch,
  type PenaltyRuleRecord,
} from '../penalty-catalog.ports.js';
import {
  PointAdjustmentsRepository,
  type NewPointAdjustment,
  type PointAdjustmentRecord,
} from '../point-adjustments.ports.js';
import {
  FamilyContextReader,
  PeriodPointsReader,
  TaskLogsRepository,
  type FamilyContext,
  type NewTaskLog,
  type PeriodPoints,
  type TaskLogFilter,
  type TaskLogRecord,
  type TaskLogReview,
  type TaskLogReviewGuard,
} from '../task-logs.ports.js';

export class FixedClock extends Clock {
  current = new Date('2026-12-16T15:00:00Z');
  now(): Date {
    return new Date(this.current);
  }
}

export class InMemoryFamilyContexts extends FamilyContextReader {
  /** Clave: `${familyId}:${userId}`. */
  readonly entries = new Map<string, FamilyContext>();

  grant(familyId: string, userId: string, context: FamilyContext): void {
    this.entries.set(`${familyId}:${userId}`, context);
  }

  async find(familyId: string, userId: string) {
    const context = this.entries.get(`${familyId}:${userId}`);
    return context ? structuredClone(context) : null;
  }
}

type StoredLog = TaskLogRecord & { familyId: string };

export class InMemoryTaskLogs extends TaskLogsRepository {
  members = new Map<string, { familyId: string; active: boolean }>();
  tasks = new Map<string, { familyId: string; name: string; points: number; active: boolean }>();
  logs: StoredLog[] = [];

  async findMember(familyId: string, memberId: string) {
    const member = this.members.get(memberId);
    return member?.familyId === familyId ? { active: member.active } : null;
  }

  async findTask(familyId: string, taskId: string) {
    const task = this.tasks.get(taskId);
    return task?.familyId === familyId ? { points: task.points, active: task.active } : null;
  }

  async create(familyId: string, log: NewTaskLog) {
    const stored: StoredLog = {
      ...log,
      id: randomUUID(),
      familyId,
      taskName: this.tasks.get(log.taskId)!.name,
      reviewedByMemberId: null,
      reviewedAt: null,
      createdAt: new Date(),
    };
    this.logs.push(stored);
    return publicLog(stored);
  }

  async list(familyId: string, filter: TaskLogFilter, after: PageCursor | null, limit: number) {
    return this.logs
      .filter(
        (log) =>
          log.familyId === familyId &&
          (!filter.status || log.status === filter.status) &&
          (!filter.doneByMemberId || log.doneByMemberId === filter.doneByMemberId),
      )
      .toSorted((a, b) => compareDesc(position(a), position(b)))
      .filter((log) => !after || compareDesc(position(log), after) > 0)
      .slice(0, limit)
      .map(publicLog);
  }

  async review(familyId: string, logId: string, guard: TaskLogReviewGuard, review: TaskLogReview) {
    const log = this.logs.find((l) => l.familyId === familyId && l.id === logId);
    if (!log) return null;
    guard(structuredClone(log));
    Object.assign(log, review);
    return publicLog(log);
  }
}

type StoredAdjustment = PointAdjustmentRecord & { familyId: string };

export class InMemoryPointAdjustments extends PointAdjustmentsRepository {
  members = new Map<string, { familyId: string; active: boolean }>();
  adjustments: StoredAdjustment[] = [];

  async findMember(familyId: string, memberId: string) {
    const member = this.members.get(memberId);
    return member?.familyId === familyId ? { active: member.active } : null;
  }

  async create(familyId: string, adjustment: NewPointAdjustment) {
    const stored: StoredAdjustment = {
      ...adjustment,
      id: randomUUID(),
      familyId,
      createdAt: new Date(),
    };
    this.adjustments.push(stored);
    return withoutFamily(stored);
  }

  async list(
    familyId: string,
    filter: { memberId?: string },
    after: PageCursor | null,
    limit: number,
  ) {
    return this.adjustments
      .filter(
        (a) => a.familyId === familyId && (!filter.memberId || a.memberId === filter.memberId),
      )
      .toSorted((a, b) => compareDesc(effectivePosition(a), effectivePosition(b)))
      .filter((a) => !after || compareDesc(effectivePosition(a), after) > 0)
      .slice(0, limit)
      .map(withoutFamily);
  }
}

export class InMemoryPeriodPoints extends PeriodPointsReader {
  data: PeriodPoints = { members: [], earned: [], pending: [] };
  requested: PeriodBounds[] = [];

  async load(_familyId: string, period: PeriodBounds) {
    this.requested.push(period);
    return structuredClone(this.data);
  }
}

export class InMemoryClosedPeriods extends ClosedPeriodsReader {
  /** Resultados por familia; los periodos se deducen de ellos. */
  results: Array<MemberResultRecord & { familyId: string; periodEnd: Date }> = [];

  async listPeriods(familyId: string, before: Date | null, limit: number) {
    const periods = new Map<number, PeriodBounds>();
    for (const r of this.results) {
      if (r.familyId === familyId && (!before || r.periodStart < before)) {
        periods.set(r.periodStart.getTime(), { start: r.periodStart, end: r.periodEnd });
      }
    }
    return [...periods.values()]
      .toSorted((a, b) => b.start.getTime() - a.start.getTime())
      .slice(0, limit);
  }

  async listResults(familyId: string, periodStarts: Date[]) {
    const starts = new Set(periodStarts.map((d) => d.getTime()));
    return this.results
      .filter((r) => r.familyId === familyId && starts.has(r.periodStart.getTime()))
      .map((r) => {
        const { familyId: _, periodEnd: __, ...record } = r;
        return structuredClone(record);
      });
  }
}

type StoredAssignment = PenaltyAssignmentRecord & { familyId: string };

export class InMemoryPenaltyAssignments extends PenaltyAssignmentsRepository {
  rows: StoredAssignment[] = [];

  add(familyId: string, data: Partial<PenaltyAssignmentRecord> & { memberId: string }) {
    const row: StoredAssignment = {
      id: randomUUID(),
      familyId,
      penalty: { id: randomUUID(), name: 'Lavar el auto', description: null },
      ruleName: 'Dos seguidas',
      period: null,
      status: 'pending',
      dueAt: null,
      resolvedAt: null,
      resolvedByMemberId: null,
      note: null,
      createdAt: new Date(),
      ...data,
    };
    this.rows.push(row);
    return row;
  }

  async list(
    familyId: string,
    filter: PenaltyAssignmentFilter,
    after: PageCursor | null,
    limit: number,
  ) {
    return this.rows
      .filter(
        (row) =>
          row.familyId === familyId &&
          (!filter.status || row.status === filter.status) &&
          (!filter.memberId || row.memberId === filter.memberId),
      )
      .toSorted((a, b) => compareDesc(createdPosition(a), createdPosition(b)))
      .filter((row) => !after || compareDesc(createdPosition(row), after) > 0)
      .slice(0, limit)
      .map(withoutFamily);
  }

  async resolve(
    familyId: string,
    assignmentId: string,
    guard: PenaltyResolutionGuard,
    change: PenaltyResolutionChange,
  ) {
    const row = this.rows.find((r) => r.familyId === familyId && r.id === assignmentId);
    if (!row) return null;
    guard(structuredClone(row));
    Object.assign(row, change);
    return withoutFamily(row);
  }
}

type StoredPenalty = PenaltyRecord & { familyId: string };
type StoredRule = Omit<PenaltyRuleRecord, 'penalty'> & {
  familyId: string;
  penaltyId: string | null;
};

export class InMemoryPenaltyCatalog extends PenaltyCatalogRepository {
  penalties: StoredPenalty[] = [];
  rules: StoredRule[] = [];

  addPenalty(familyId: string, data: Partial<PenaltyRecord> & { name: string }): PenaltyRecord {
    const penalty = {
      id: randomUUID(),
      familyId,
      description: null,
      isDefault: true,
      active: true,
      ...data,
    };
    this.penalties.push(penalty);
    return withoutFamily(penalty);
  }

  addRule(familyId: string, data: Partial<StoredRule> = {}): PenaltyRuleRecord {
    const rule: StoredRule = {
      id: randomUUID(),
      familyId,
      name: 'Dos seguidas',
      mode: 'consecutive',
      missesRequired: 2,
      windowPeriods: null,
      penaltyId: null,
      active: true,
      ...data,
    };
    this.rules.push(rule);
    return this.toRule(rule);
  }

  async listPenalties(familyId: string) {
    return this.penalties.filter((p) => p.familyId === familyId).map(withoutFamily);
  }

  async hasPenalty(familyId: string, penaltyId: string) {
    return this.penalties.some((p) => p.familyId === familyId && p.id === penaltyId);
  }

  async createPenalty(familyId: string, data: NewPenalty) {
    this.assertUniqueName(familyId, data.name);
    return this.addPenalty(familyId, { ...data, isDefault: false });
  }

  async updatePenalty(familyId: string, penaltyId: string, patch: PenaltyPatch) {
    const penalty = this.penalties.find((p) => p.familyId === familyId && p.id === penaltyId);
    if (!penalty) return null;
    if (patch.name !== undefined) this.assertUniqueName(familyId, patch.name, penaltyId);
    assignDefined(penalty, patch);
    return withoutFamily(penalty);
  }

  async listRules(familyId: string) {
    return this.rules.filter((r) => r.familyId === familyId).map((r) => this.toRule(r));
  }

  async createRule(familyId: string, data: NewPenaltyRule) {
    return this.addRule(familyId, data);
  }

  async updateRule(
    familyId: string,
    ruleId: string,
    decide: (current: PenaltyRuleShape) => PenaltyRulePatch,
  ) {
    const rule = this.rules.find((r) => r.familyId === familyId && r.id === ruleId);
    if (!rule) return null;
    const { mode, missesRequired, windowPeriods } = rule;
    assignDefined(rule, decide({ mode, missesRequired, windowPeriods }));
    return this.toRule(rule);
  }

  private toRule(stored: StoredRule): PenaltyRuleRecord {
    const { familyId: _, penaltyId, ...rule } = stored;
    const penalty = this.penalties.find((p) => p.id === penaltyId);
    return structuredClone({
      ...rule,
      penalty: penalty ? { id: penalty.id, name: penalty.name, active: penalty.active } : null,
    });
  }

  /** Como el índice único de la BD: mismo nombre sin distinguir mayúsculas. */
  private assertUniqueName(familyId: string, name: string, exceptId?: string): void {
    const taken = this.penalties.some(
      (p) =>
        p.familyId === familyId && p.id !== exceptId && p.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new DuplicatePenaltyNameError();
  }
}

function assignDefined(target: object, patch: object): void {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) Object.assign(target, { [key]: value });
  }
}

function withoutFamily<T extends { familyId: string }>(row: T): Omit<T, 'familyId'> {
  const { familyId: _, ...rest } = row;
  return structuredClone(rest);
}

const position = (log: TaskLogRecord): PageCursor => ({ at: log.doneAt, id: log.id });
const createdPosition = (row: StoredAssignment): PageCursor => ({ at: row.createdAt, id: row.id });

/** Orden del historial: `at` y luego `id`, de mayor a menor (como Postgres). */
function effectivePosition(adjustment: StoredAdjustment): PageCursor {
  return { at: adjustment.effectiveAt, id: adjustment.id };
}

function compareDesc(a: PageCursor, b: PageCursor): number {
  const byId = a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  return b.at.getTime() - a.at.getTime() || byId;
}

function publicLog(log: StoredLog): TaskLogRecord {
  const { familyId: _, ...record } = log;
  return structuredClone(record);
}
