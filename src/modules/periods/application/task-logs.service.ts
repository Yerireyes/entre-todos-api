import { Injectable } from '@nestjs/common';
import {
  decodeTaskLogCursor,
  encodeTaskLogCursor,
  type CreateTaskLogBody,
  type ListTaskLogsQuery,
  type ReviewTaskLogBody,
  type TaskLog,
  type TaskLogPage,
} from '../../../contracts/index.js';
import {
  checkTaskLog,
  checkTaskLogReview,
  familyPeriodConfig,
  getPeriodContaining,
  initialTaskLogStatus,
} from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import { requireFamilyContext } from './family-context.js';
import { reviewError, taskLogError, TaskLogNotFoundError } from './task-logs.errors.js';
import { FamilyContextReader, TaskLogsRepository, type TaskLogRecord } from './task-logs.ports.js';

/**
 * Registro de tareas hechas. Los puntos se copian de la tarea al registrar y ya no cambian
 * (ADR 0003). Lo que registra un niño queda pendiente si la familia lo pide, hasta que lo
 * revise un adulto; solo los registros aprobados cuentan para la meta.
 */
@Injectable()
export class TaskLogsService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly logs: TaskLogsRepository,
    private readonly clock: Clock,
  ) {}

  async create(userId: string, familyId: string, body: CreateTaskLogBody): Promise<TaskLog> {
    const family = await requireFamilyContext(this.families, userId, familyId);
    const { actor } = family;
    const now = this.clock.now();
    const doneByMemberId = body.doneByMemberId ?? actor.memberId;
    const doneAt = body.doneAt ? new Date(body.doneAt) : now;

    const [doneBy, task] = await Promise.all([
      this.logs.findMember(familyId, doneByMemberId),
      this.logs.findTask(familyId, body.taskId),
    ]);
    const violation = checkTaskLog(actor, {
      doneByMemberId,
      doneBy,
      task,
      doneAt,
      currentPeriod: getPeriodContaining(now, familyPeriodConfig(family)),
    });
    if (violation) throw taskLogError(violation);

    const log = await this.logs.create(familyId, {
      taskId: body.taskId,
      doneByMemberId,
      loggedByMemberId: actor.memberId,
      pointsAwarded: task!.points,
      doneAt,
      note: body.note ?? null,
      status: initialTaskLogStatus(actor, family.settings),
    });
    return toTaskLog(log);
  }

  /** Historial de la familia, visible para cualquier miembro. */
  async list(userId: string, familyId: string, query: ListTaskLogsQuery): Promise<TaskLogPage> {
    await requireFamilyContext(this.families, userId, familyId);
    const after = query.cursor ? decodeTaskLogCursor(query.cursor) : null;
    // Uno de más para saber si hay otra página sin contar el total.
    const rows = await this.logs.list(
      familyId,
      { status: query.status, doneByMemberId: query.memberId },
      after,
      query.limit + 1,
    );
    const items = rows.slice(0, query.limit);
    const last = items.at(-1);
    return {
      items: items.map(toTaskLog),
      nextCursor:
        rows.length > query.limit && last
          ? encodeTaskLogCursor({ doneAt: last.doneAt, id: last.id })
          : null,
    };
  }

  /** Aprueba o rechaza un registro pendiente de otro miembro. */
  async review(
    userId: string,
    familyId: string,
    logId: string,
    body: ReviewTaskLogBody,
  ): Promise<TaskLog> {
    const { actor } = await requireFamilyContext(this.families, userId, familyId);
    const reviewed = await this.logs.review(
      familyId,
      logId,
      (log) => {
        // Con el registro ya bloqueado: otro adulto pudo revisarlo justo antes.
        const violation = checkTaskLogReview(actor, log);
        if (violation) throw reviewError(violation);
      },
      { status: body.status, reviewedByMemberId: actor.memberId, reviewedAt: this.clock.now() },
    );
    if (!reviewed) throw new TaskLogNotFoundError();
    return toTaskLog(reviewed);
  }
}

function toTaskLog(log: TaskLogRecord): TaskLog {
  return {
    id: log.id,
    taskId: log.taskId,
    taskName: log.taskName,
    doneByMemberId: log.doneByMemberId,
    loggedByMemberId: log.loggedByMemberId,
    pointsAwarded: log.pointsAwarded,
    doneAt: log.doneAt.toISOString(),
    note: log.note,
    status: log.status,
    reviewedByMemberId: log.reviewedByMemberId,
    reviewedAt: log.reviewedAt?.toISOString() ?? null,
    createdAt: log.createdAt.toISOString(),
  };
}
