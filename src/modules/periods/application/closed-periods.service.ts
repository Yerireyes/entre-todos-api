import { Injectable } from '@nestjs/common';
import {
  decodePageCursor,
  encodePageCursor,
  type ClosedPeriod,
  type ClosedPeriodPage,
  type ListClosedPeriodsQuery,
} from '../../../contracts/index.js';
import { compareMembers, type PeriodBounds } from '../../../domain/index.js';
import { ClosedPeriodsReader, type MemberResultRecord } from './closed-periods.ports.js';
import { requireFamilyContext } from './family-context.js';
import { FamilyContextReader } from './task-logs.ports.js';

/** Historial de periodos que ya cerró el worker: quién llegó a su meta y qué penitencias hubo. */
@Injectable()
export class ClosedPeriodsService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly periods: ClosedPeriodsReader,
  ) {}

  async list(
    userId: string,
    familyId: string,
    query: ListClosedPeriodsQuery,
  ): Promise<ClosedPeriodPage> {
    await requireFamilyContext(this.families, userId, familyId);
    const after = query.cursor ? decodePageCursor(query.cursor) : null;
    // Uno de más para saber si hay otra página sin contar el total.
    const periods = await this.periods.listPeriods(familyId, after?.at ?? null, query.limit + 1);
    const shown = periods.slice(0, query.limit);
    const results = shown.length
      ? await this.periods.listResults(
          familyId,
          shown.map((period) => period.start),
        )
      : [];

    const last = shown.at(-1);
    return {
      items: shown.map((period) => toClosedPeriod(period, results)),
      // Dentro de una familia, un periodo se identifica por su inicio: el `id` del cursor es
      // el de la familia y solo cuenta `at`.
      nextCursor:
        periods.length > query.limit && last
          ? encodePageCursor({ at: last.start, id: familyId })
          : null,
    };
  }
}

function toClosedPeriod(period: PeriodBounds, results: MemberResultRecord[]): ClosedPeriod {
  return {
    start: period.start.toISOString(),
    end: period.end.toISOString(),
    members: results
      .filter((result) => result.periodStart.getTime() === period.start.getTime())
      .toSorted(compareMembers)
      .map((result) => ({
        memberId: result.memberId,
        targetPoints: result.targetPoints,
        earnedPoints: result.earnedPoints,
        met: result.met,
        penalties: result.penalties.map(({ id, name, status }) => ({ id, name, status })),
      })),
  };
}
