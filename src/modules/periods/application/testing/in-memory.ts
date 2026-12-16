/**
 * Dobles en memoria de los puertos de registros y progreso, para los tests unitarios.
 * Esta carpeta no entra en el build (tsconfig.build.json la excluye).
 */
import { randomUUID } from 'node:crypto';
import type { PageCursor } from '../../../../contracts/index.js';
import type { PeriodBounds } from '../../../../domain/index.js';
import { Clock } from '../../../../infrastructure/time/clock.js';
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

export class InMemoryPeriodPoints extends PeriodPointsReader {
  data: PeriodPoints = { members: [], earned: [], pending: [] };
  requested: PeriodBounds[] = [];

  async load(_familyId: string, period: PeriodBounds) {
    this.requested.push(period);
    return structuredClone(this.data);
  }
}

const position = (log: TaskLogRecord): PageCursor => ({ at: log.doneAt, id: log.id });

/** Orden del historial: `at` y luego `id`, de mayor a menor (como Postgres). */
function compareDesc(a: PageCursor, b: PageCursor): number {
  const byId = a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  return b.at.getTime() - a.at.getTime() || byId;
}

function publicLog(log: StoredLog): TaskLogRecord {
  const { familyId: _, ...record } = log;
  return structuredClone(record);
}
