import { describe, expect, it } from 'vitest';
import {
  applyDueChange,
  familyPeriodAt,
  previousFamilyPeriod,
  schedulePeriodChange,
  withDueChangeApplied,
  type FamilyPeriodState,
} from './family-periods.js';
import { computeMemberTargets } from './scoring.js';

// Lima: UTC−5 todo el año. El lunes 21 de diciembre de 2026 empieza a las 05:00Z.
const at = (iso: string) => new Date(iso);
const span = (period: { start: Date; end: Date } | null) =>
  period && { start: period.start.toISOString(), end: period.end.toISOString() };

const family = (overrides: Partial<FamilyPeriodState> = {}): FamilyPeriodState => ({
  periodType: 'weekly',
  timezone: 'America/Lima',
  weekStartsOn: 1,
  periodAnchor: null,
  createdAt: at('2026-11-01T12:00:00Z'),
  targetPoints: 70,
  periodsSince: null,
  pendingChange: null,
  ...overrides,
});

describe('familyPeriodAt', () => {
  it('sin cambios: la semana de la familia, completa y con su meta', () => {
    const period = familyPeriodAt(family(), at('2026-12-16T15:00:00Z'));
    expect(span(period)).toEqual({
      start: '2026-12-14T05:00:00.000Z',
      end: '2026-12-21T05:00:00.000Z',
    });
    expect(period).toMatchObject({ targetPoints: 70, share: 1 });
  });
});

describe('schedulePeriodChange', () => {
  it('el domingo a las 23:59 el cambio vale desde el lunes siguiente (en un minuto)', () => {
    const change = schedulePeriodChange(
      family(),
      { targetPoints: 120 },
      at('2026-12-21T04:59:00Z'),
    );
    expect(change).toEqual({ targetPoints: 120, effectiveFrom: at('2026-12-21T05:00:00Z') });
  });

  it('el lunes a las 00:30 la semana nueva ya empezó: vale desde el lunes de la otra', () => {
    const change = schedulePeriodChange(
      family(),
      { targetPoints: 120 },
      at('2026-12-21T05:30:00Z'),
    );
    expect(change).toEqual({ targetPoints: 120, effectiveFrom: at('2026-12-28T05:00:00Z') });
  });

  it('se combina con lo ya programado, y un valor igual al vigente deja de ser un cambio', () => {
    const now = at('2026-12-16T15:00:00Z');
    const first = schedulePeriodChange(family(), { targetPoints: 120 }, now);
    const second = schedulePeriodChange(family({ pendingChange: first }), { weekStartsOn: 4 }, now);
    expect(second).toEqual({
      targetPoints: 120,
      weekStartsOn: 4,
      effectiveFrom: at('2026-12-21T05:00:00Z'),
    });

    const third = schedulePeriodChange(
      family({ pendingChange: second }),
      { targetPoints: 70 },
      now,
    );
    expect(third).toEqual({ weekStartsOn: 4, effectiveFrom: at('2026-12-21T05:00:00Z') });

    expect(
      schedulePeriodChange(family({ pendingChange: third }), { weekStartsOn: 1 }, now),
    ).toBeNull();
  });

  it('sin diferencias con lo vigente no programa nada', () => {
    expect(
      schedulePeriodChange(
        family(),
        { targetPoints: 70, timezone: 'America/Lima' },
        at('2026-12-16T15:00:00Z'),
      ),
    ).toBeNull();
  });

  it('meta a null también es un cambio', () => {
    expect(
      schedulePeriodChange(family(), { targetPoints: null }, at('2026-12-16T15:00:00Z')),
    ).toEqual({ targetPoints: null, effectiveFrom: at('2026-12-21T05:00:00Z') });
  });
});

describe('con un cambio de meta programado', () => {
  const pending = family({
    pendingChange: { targetPoints: 120, effectiveFrom: at('2026-12-28T05:00:00Z') },
  });

  it('la semana en curso conserva la meta vieja y la siguiente usa la nueva', () => {
    expect(familyPeriodAt(pending, at('2026-12-22T12:00:00Z')).targetPoints).toBe(70);
    expect(familyPeriodAt(pending, at('2026-12-29T12:00:00Z')).targetPoints).toBe(120);
  });

  it('el periodo que se cierra tras el cambio es el viejo, con su meta', () => {
    const previous = previousFamilyPeriod(pending, at('2026-12-28T06:05:00Z'));
    expect(span(previous)).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2026-12-28T05:00:00.000Z',
    });
    expect(previous?.targetPoints).toBe(70);
  });

  it('al aplicarlo solo cambia la meta', () => {
    expect(applyDueChange(pending, at('2026-12-28T04:59:00Z'))).toBeNull();
    expect(applyDueChange(pending, at('2026-12-28T05:00:00Z'))).toEqual({
      timezone: 'America/Lima',
      weekStartsOn: 1,
      periodType: 'weekly',
      targetPoints: 120,
      periodAnchor: null,
      periodsSince: null,
    });
  });
});

describe('con un cambio de día de inicio programado (lunes → jueves)', () => {
  const now = at('2026-12-16T15:00:00Z');
  const pending = family({
    pendingChange: schedulePeriodChange(family(), { weekStartsOn: 4 }, now),
  });

  it('entre el último lunes y el primer jueves hay un periodo de transición con meta proporcional', () => {
    const transition = familyPeriodAt(pending, at('2026-12-22T12:00:00Z'));
    expect(span(transition)).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2026-12-24T05:00:00.000Z',
    });
    expect(transition.share).toBeCloseTo(3 / 7);
    expect(span(familyPeriodAt(pending, at('2026-12-25T12:00:00Z')))).toEqual({
      start: '2026-12-24T05:00:00.000Z',
      end: '2026-12-31T05:00:00.000Z',
    });
  });

  it('los periodos anteriores siguen siendo semanas de lunes, sin huecos ni solapes', () => {
    expect(span(previousFamilyPeriod(pending, at('2026-12-22T12:00:00Z')))).toEqual({
      start: '2026-12-14T05:00:00.000Z',
      end: '2026-12-21T05:00:00.000Z',
    });
    expect(span(previousFamilyPeriod(pending, at('2026-12-25T12:00:00Z')))).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2026-12-24T05:00:00.000Z',
    });
  });

  it('aplicado el cambio, los periodos son los mismos y el viejo ya no se calcula', () => {
    const applied = withDueChangeApplied(pending, at('2026-12-21T06:05:00Z'));
    expect(applied).toMatchObject({
      weekStartsOn: 4,
      pendingChange: null,
      periodsSince: at('2026-12-21T05:00:00Z'),
    });
    expect(familyPeriodAt(applied, at('2026-12-22T12:00:00Z'))).toEqual(
      familyPeriodAt(pending, at('2026-12-22T12:00:00Z')),
    );
    expect(previousFamilyPeriod(applied, at('2026-12-22T12:00:00Z'))).toBeNull();
    expect(span(previousFamilyPeriod(applied, at('2026-12-25T12:00:00Z')))).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2026-12-24T05:00:00.000Z',
    });
  });
});

describe('otros cambios de estructura', () => {
  const now = at('2026-12-16T15:00:00Z');

  it('de semanal a quincenal con el mismo día de inicio no hay transición', () => {
    const pending = family({
      pendingChange: schedulePeriodChange(family(), { periodType: 'biweekly' }, now),
    });
    const first = familyPeriodAt(pending, at('2026-12-22T12:00:00Z'));
    expect(span(first)).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2027-01-04T05:00:00.000Z',
    });
    expect(first.share).toBe(1);
    expect(span(familyPeriodAt(pending, at('2027-01-05T12:00:00Z')))).toEqual({
      start: '2027-01-04T05:00:00.000Z',
      end: '2027-01-18T05:00:00.000Z',
    });
  });

  it('un cambio de zona horaria recorta el primer periodo a partir del cambio', () => {
    const pending = family({
      pendingChange: schedulePeriodChange(family(), { timezone: 'Europe/Madrid' }, now),
    });
    // La semana de Madrid empieza el domingo 20 a las 23:00Z, antes del cambio (lunes 05:00Z).
    const transition = familyPeriodAt(pending, at('2026-12-22T12:00:00Z'));
    expect(span(transition)).toEqual({
      start: '2026-12-21T05:00:00.000Z',
      end: '2026-12-27T23:00:00.000Z',
    });
    expect(transition.share).toBeCloseTo(162 / 168);
  });
});

describe('computeMemberTargets en un periodo de transición', () => {
  it('reduce en proporción la meta familiar y las fijas', () => {
    const members = [
      { memberId: 'ana', capacityPercent: 100, targetPoints: null },
      { memberId: 'beto', capacityPercent: 100, targetPoints: null },
      { memberId: 'mateo', capacityPercent: 40, targetPoints: 20 },
    ];
    const targets = computeMemberTargets(90, members, 0.5);
    expect(Object.fromEntries(targets)).toEqual({ ana: 18, beto: 17, mateo: 10 });
  });

  it('rechaza una fracción fuera de rango', () => {
    expect(() => computeMemberTargets(70, [], 0)).toThrow('share fuera de rango');
  });
});
