import { describe, expect, it } from 'vitest';
import { ClosePeriodsService } from './close-periods.service.js';
import {
  PeriodsRepository,
  type ClosureSaved,
  type FamilyPeriodSettings,
  type PeriodClosure,
  type PeriodContext,
} from './periods.repository.js';

/** Repositorio en memoria: prueba la lógica del servicio sin base de datos. */
class InMemoryPeriodsRepository extends PeriodsRepository {
  saved: PeriodClosure[] = [];

  constructor(
    private readonly families: FamilyPeriodSettings[],
    private readonly context: PeriodContext,
  ) {
    super();
  }

  async listFamilies() {
    return this.families;
  }

  async loadContext() {
    return this.context;
  }

  async saveClosure(closure: PeriodClosure): Promise<ClosureSaved> {
    this.saved.push(closure);
    return {
      resultsSaved: closure.outcomes.length,
      penaltiesAssigned: closure.penalties.length,
    };
  }
}

const family: FamilyPeriodSettings = {
  id: 'familia',
  timezone: 'America/Mexico_City',
  weekStartsOn: 1,
  periodType: 'weekly',
  periodAnchor: null,
  targetPoints: 100,
  createdAt: new Date('2026-11-01T00:00:00Z'),
};

const baseContext: PeriodContext = {
  alreadyClosed: false,
  members: [
    { memberId: 'mama', capacityPercent: 100, targetPoints: null },
    { memberId: 'mateo', capacityPercent: 25, targetPoints: null },
  ],
  earned: [
    { memberId: 'mama', points: 85 },
    { memberId: 'mateo', points: 10 },
  ],
  rules: [{ id: 'regla', mode: 'consecutive', missesRequired: 2, penaltyId: null }],
  activePenaltyIds: ['sin-postre'],
  history: new Map([['mateo', [{ met: false, triggeredRuleIds: [] }]]]),
};

// Lunes 14 de diciembre de 2026, 01:05 en Ciudad de México → se cierra la semana del 7 al 14.
const now = new Date('2026-12-14T07:05:00Z');

describe('ClosePeriodsService', () => {
  it('calcula metas, guarda resultados y asigna la penitencia al segundo incumplimiento seguido', async () => {
    const repository = new InMemoryPeriodsRepository([family], baseContext);
    const summary = await new ClosePeriodsService(repository, () => 0).closeDuePeriods(now);

    expect(summary).toMatchObject({ periodsClosed: 1, resultsSaved: 2, penaltiesAssigned: 1 });
    const [closure] = repository.saved;
    expect(closure?.period.start.toISOString()).toBe('2026-12-07T06:00:00.000Z');
    expect(closure?.outcomes).toEqual([
      { memberId: 'mama', targetPoints: 80, earnedPoints: 85, met: true },
      { memberId: 'mateo', targetPoints: 20, earnedPoints: 10, met: false },
    ]);
    expect(closure?.penalties).toEqual([
      { memberId: 'mateo', ruleId: 'regla', penaltyId: 'sin-postre' },
    ]);
  });

  it('no hace nada si el periodo ya estaba cerrado', async () => {
    const repository = new InMemoryPeriodsRepository([family], {
      ...baseContext,
      alreadyClosed: true,
    });
    const summary = await new ClosePeriodsService(repository).closeDuePeriods(now);
    expect(summary.periodsClosed).toBe(0);
    expect(repository.saved).toHaveLength(0);
  });

  it('ignora familias creadas después del periodo', async () => {
    const repository = new InMemoryPeriodsRepository(
      [{ ...family, createdAt: new Date('2026-12-14T07:00:00Z') }],
      baseContext,
    );
    await new ClosePeriodsService(repository).closeDuePeriods(now);
    expect(repository.saved).toHaveLength(0);
  });

  it('un error en una familia no detiene a las demás', async () => {
    const repository = new InMemoryPeriodsRepository(
      [{ ...family, id: 'rota', timezone: 'Zona/Invalida' }, family],
      baseContext,
    );
    const summary = await new ClosePeriodsService(repository).closeDuePeriods(now);
    expect(summary.failedFamilyIds).toEqual(['rota']);
    expect(summary.periodsClosed).toBe(1);
  });
});
