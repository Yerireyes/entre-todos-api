import { Injectable } from '@nestjs/common';
import { toCursorPage } from '../../../application/pagination.js';
import {
  decodePageCursor,
  type CreatePointAdjustmentBody,
  type ListPointAdjustmentsQuery,
  type PointAdjustment,
  type PointAdjustmentPage,
} from '../../../contracts/index.js';
import { checkPointAdjustment } from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import { requireFamilyContext } from './family-context.js';
import { pointAdjustmentError } from './point-adjustments.errors.js';
import {
  PointAdjustmentsRepository,
  type PointAdjustmentRecord,
} from './point-adjustments.ports.js';
import { FamilyContextReader } from './task-logs.ports.js';

/**
 * Bonos y descuentos de puntos que aplica un admin. Cuentan desde el instante en que se crean,
 * así que entran en el periodo en curso: el cierre y el progreso ya los suman.
 */
@Injectable()
export class PointAdjustmentsService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly adjustments: PointAdjustmentsRepository,
    private readonly clock: Clock,
  ) {}

  async create(
    userId: string,
    familyId: string,
    body: CreatePointAdjustmentBody,
  ): Promise<PointAdjustment> {
    const { actor } = await requireFamilyContext(this.families, userId, familyId);
    const member = await this.adjustments.findMember(familyId, body.memberId);
    const violation = checkPointAdjustment(actor, { memberId: body.memberId, member });
    if (violation) throw pointAdjustmentError(violation);

    const adjustment = await this.adjustments.create(familyId, {
      memberId: body.memberId,
      points: body.points,
      reason: body.reason,
      effectiveAt: this.clock.now(),
      createdByMemberId: actor.memberId,
    });
    return toPointAdjustment(adjustment);
  }

  /** Visibles para cualquier miembro: cada uno ve por qué subieron o bajaron sus puntos. */
  async list(
    userId: string,
    familyId: string,
    query: ListPointAdjustmentsQuery,
  ): Promise<PointAdjustmentPage> {
    await requireFamilyContext(this.families, userId, familyId);
    const after = query.cursor ? decodePageCursor(query.cursor) : null;
    // Uno de más para saber si hay otra página sin contar el total.
    const rows = await this.adjustments.list(
      familyId,
      { memberId: query.memberId },
      after,
      query.limit + 1,
    );
    return toCursorPage(rows, query.limit, (row) => row.effectiveAt, toPointAdjustment);
  }
}

function toPointAdjustment(adjustment: PointAdjustmentRecord): PointAdjustment {
  return {
    id: adjustment.id,
    memberId: adjustment.memberId,
    points: adjustment.points,
    reason: adjustment.reason,
    effectiveAt: adjustment.effectiveAt.toISOString(),
    createdByMemberId: adjustment.createdByMemberId,
    createdAt: adjustment.createdAt.toISOString(),
  };
}
