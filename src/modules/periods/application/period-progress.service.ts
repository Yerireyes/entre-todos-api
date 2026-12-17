import { Injectable } from '@nestjs/common';
import type { PeriodProgress } from '../../../contracts/index.js';
import { compareMembers, computePeriodProgress, familyPeriodAt } from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import { requireFamilyContext } from './family-context.js';
import { FamilyContextReader, PeriodPointsReader } from './task-logs.ports.js';

/** Cómo va cada miembro en el periodo en curso, frente a su meta. */
@Injectable()
export class PeriodProgressService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly points: PeriodPointsReader,
    private readonly clock: Clock,
  ) {}

  async current(userId: string, familyId: string): Promise<PeriodProgress> {
    const family = await requireFamilyContext(this.families, userId, familyId);
    // Con la configuración que rige este periodo (puede venir de un cambio programado).
    const period = familyPeriodAt(family, this.clock.now());
    const { members, earned, pending } = await this.points.load(familyId, {
      start: period.start,
      end: period.end,
    });

    const progress = computePeriodProgress(
      period.targetPoints,
      members.toSorted(compareMembers),
      earned,
      pending,
      period.share,
    );
    return {
      period: { start: period.start.toISOString(), end: period.end.toISOString() },
      // En un periodo de transición, la meta ya reducida en proporción.
      familyTargetPoints:
        period.targetPoints === null ? null : Math.round(period.targetPoints * period.share),
      members: progress.map(({ memberId, targetPoints, earnedPoints, pendingPoints, met }) => ({
        memberId,
        targetPoints,
        earnedPoints,
        pendingPoints,
        met,
      })),
    };
  }
}
