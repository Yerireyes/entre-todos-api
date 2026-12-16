import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { TaskLogCursor } from '../../../contracts/index.js';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { members, taskLogs, tasks } from '../../../infrastructure/database/schema.js';
import {
  TaskLogsRepository,
  type NewTaskLog,
  type TaskLogFilter,
  type TaskLogRecord,
  type TaskLogReview,
  type TaskLogReviewGuard,
} from '../application/task-logs.ports.js';

const logColumns = {
  id: taskLogs.id,
  taskId: taskLogs.taskId,
  taskName: tasks.name,
  doneByMemberId: taskLogs.doneByMemberId,
  loggedByMemberId: taskLogs.loggedByMemberId,
  pointsAwarded: taskLogs.pointsAwarded,
  doneAt: taskLogs.doneAt,
  note: taskLogs.note,
  status: taskLogs.status,
  reviewedByMemberId: taskLogs.reviewedByMemberId,
  reviewedAt: taskLogs.reviewedAt,
  createdAt: taskLogs.createdAt,
};

@Injectable()
export class DrizzleTaskLogsRepository extends TaskLogsRepository {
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

  async findTask(familyId: string, taskId: string) {
    const [row] = await this.db
      .select({ points: tasks.points, active: tasks.active })
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.familyId, familyId)))
      .limit(1);
    return row ?? null;
  }

  async create(familyId: string, log: NewTaskLog): Promise<TaskLogRecord> {
    const [created] = await this.db
      .insert(taskLogs)
      .values({ ...log, familyId })
      .returning({ id: taskLogs.id });
    return (await this.findById(this.db, familyId, created!.id))!;
  }

  list(
    familyId: string,
    filter: TaskLogFilter,
    after: TaskLogCursor | null,
    limit: number,
  ): Promise<TaskLogRecord[]> {
    const conditions: Array<SQL | undefined> = [
      eq(taskLogs.familyId, familyId),
      filter.status ? eq(taskLogs.status, filter.status) : undefined,
      filter.doneByMemberId ? eq(taskLogs.doneByMemberId, filter.doneByMemberId) : undefined,
      // Comparación de filas: lo que va después del cursor en orden (doneAt, id) descendente.
      after
        ? sql`(${taskLogs.doneAt}, ${taskLogs.id}) < (${after.doneAt.toISOString()}::timestamptz, ${after.id}::uuid)`
        : undefined,
    ];
    return this.db
      .select(logColumns)
      .from(taskLogs)
      .innerJoin(tasks, eq(tasks.id, taskLogs.taskId))
      .where(and(...conditions))
      .orderBy(desc(taskLogs.doneAt), desc(taskLogs.id))
      .limit(limit);
  }

  review(
    familyId: string,
    logId: string,
    guard: TaskLogReviewGuard,
    review: TaskLogReview,
  ): Promise<TaskLogRecord | null> {
    return this.db.transaction(async (tx) => {
      // Una segunda revisión simultánea espera aquí y, al seguir, ve el registro ya revisado.
      const [current] = await tx
        .select({ doneByMemberId: taskLogs.doneByMemberId, status: taskLogs.status })
        .from(taskLogs)
        .where(and(eq(taskLogs.id, logId), eq(taskLogs.familyId, familyId)))
        .for('update');
      if (!current) return null;

      guard(current);

      await tx
        .update(taskLogs)
        .set(review)
        .where(and(eq(taskLogs.id, logId), eq(taskLogs.familyId, familyId)));
      return this.findById(tx, familyId, logId);
    });
  }

  private async findById(
    db: DbExecutor,
    familyId: string,
    logId: string,
  ): Promise<TaskLogRecord | null> {
    const [row] = await db
      .select(logColumns)
      .from(taskLogs)
      .innerJoin(tasks, eq(tasks.id, taskLogs.taskId))
      .where(and(eq(taskLogs.id, logId), eq(taskLogs.familyId, familyId)))
      .limit(1);
    return row ?? null;
  }
}
