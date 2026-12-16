import { Injectable } from '@nestjs/common';
import type { PeriodProgress } from '../../../contracts/index.js';
import {
  compareMembers,
  computePeriodProgress,
  familyPeriodConfig,
  getPeriodContaining,
} from '../../../domain/index.js';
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
    const period = getPeriodContaining(this.clock.now(), familyPeriodConfig(family));
    const { members, earned, pending } = await this.points.load(familyId, period);

    const progress = computePeriodProgress(
      family.targetPoints,
      members.toSorted(compareMembers),
      earned,
      pending,
    );
    return {
      period: { start: period.start.toISOString(), end: period.end.toISOString() },
      familyTargetPoints: family.targetPoints,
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
