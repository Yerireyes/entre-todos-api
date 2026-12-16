import { Injectable } from '@nestjs/common';
import { toCursorPage } from '../../../application/pagination.js';
import {
  decodePageCursor,
  type ListPenaltyAssignmentsQuery,
  type PenaltyAssignment,
  type PenaltyAssignmentPage,
  type ResolvePenaltyBody,
} from '../../../contracts/index.js';
import { checkPenaltyResolution } from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import { requireFamilyContext } from './family-context.js';
import { PenaltyAssignmentNotFoundError, resolutionError } from './penalties.errors.js';
import { PenaltyAssignmentsRepository, type PenaltyAssignmentRecord } from './penalties.ports.js';
import { FamilyContextReader } from './task-logs.ports.js';

/**
 * Penitencias que el cierre de cada periodo asigna a quien no llegó a su meta. Las ve toda la
 * familia; las resuelve otro adulto (cumplida) o un admin (perdonada).
 */
@Injectable()
export class PenaltiesService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly assignments: PenaltyAssignmentsRepository,
    private readonly clock: Clock,
  ) {}

  async list(
    userId: string,
    familyId: string,
    query: ListPenaltyAssignmentsQuery,
  ): Promise<PenaltyAssignmentPage> {
    await requireFamilyContext(this.families, userId, familyId);
    const after = query.cursor ? decodePageCursor(query.cursor) : null;
    // Una de más para saber si hay otra página sin contar el total.
    const rows = await this.assignments.list(
      familyId,
      { status: query.status, memberId: query.memberId },
      after,
      query.limit + 1,
    );
    return toCursorPage(
      rows,
      query.limit,
      (assignment) => assignment.createdAt,
      toPenaltyAssignment,
    );
  }

  async resolve(
    userId: string,
    familyId: string,
    assignmentId: string,
    body: ResolvePenaltyBody,
  ): Promise<PenaltyAssignment> {
    const { actor } = await requireFamilyContext(this.families, userId, familyId);
    const resolved = await this.assignments.resolve(
      familyId,
      assignmentId,
      (assignment) => {
        // Con la penitencia ya bloqueada: otro adulto pudo resolverla justo antes.
        const violation = checkPenaltyResolution(actor, assignment, body.resolution);
        if (violation) throw resolutionError(violation);
      },
      {
        status: body.resolution,
        note: body.note ?? null,
        resolvedByMemberId: actor.memberId,
        resolvedAt: this.clock.now(),
      },
    );
    if (!resolved) throw new PenaltyAssignmentNotFoundError();
    return toPenaltyAssignment(resolved);
  }
}

function toPenaltyAssignment(record: PenaltyAssignmentRecord): PenaltyAssignment {
  return {
    id: record.id,
    memberId: record.memberId,
    penalty: {
      id: record.penalty.id,
      name: record.penalty.name,
      description: record.penalty.description,
    },
    ruleName: record.ruleName,
    period: record.period && {
      start: record.period.start.toISOString(),
      end: record.period.end.toISOString(),
    },
    status: record.status,
    dueAt: record.dueAt?.toISOString() ?? null,
    resolvedAt: record.resolvedAt?.toISOString() ?? null,
    resolvedByMemberId: record.resolvedByMemberId,
    note: record.note,
    createdAt: record.createdAt.toISOString(),
  };
}
