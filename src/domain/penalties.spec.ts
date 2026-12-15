import { describe, expect, it } from 'vitest';
import { pickPenalty, shouldTriggerPenalty, type PeriodHistoryEntry } from './penalties.js';

const miss: PeriodHistoryEntry = { met: false, triggeredPenalty: false };
const hit: PeriodHistoryEntry = { met: true, triggeredPenalty: false };
const missTriggered: PeriodHistoryEntry = { met: false, triggeredPenalty: true };

describe('shouldTriggerPenalty · consecutive', () => {
  const rule = { mode: 'consecutive' as const, missesRequired: 2 };

  it('dispara al llegar a N incumplimientos seguidos', () => {
    expect(shouldTriggerPenalty([hit, miss, miss], rule)).toBe(true);
  });

  it('no dispara si el último periodo se cumplió', () => {
    expect(shouldTriggerPenalty([miss, miss, hit], rule)).toBe(false);
  });

  it('un periodo cumplido corta la racha', () => {
    expect(shouldTriggerPenalty([miss, hit, miss], rule)).toBe(false);
  });

  it('no vuelve a contar incumplimientos que ya generaron penitencia', () => {
    expect(shouldTriggerPenalty([miss, missTriggered, miss], rule)).toBe(false);
    expect(shouldTriggerPenalty([miss, missTriggered, miss, miss], rule)).toBe(true);
  });
});

describe('shouldTriggerPenalty · window', () => {
  const rule = { mode: 'window' as const, missesRequired: 2, windowPeriods: 4 };

  it('dispara con N incumplimientos dentro de la ventana', () => {
    expect(shouldTriggerPenalty([miss, hit, hit, miss], rule)).toBe(true);
  });

  it('ignora incumplimientos fuera de la ventana', () => {
    expect(shouldTriggerPenalty([miss, hit, hit, hit, miss], rule)).toBe(false);
  });

  it('valida la regla', () => {
    expect(() =>
      shouldTriggerPenalty([miss], { mode: 'window', missesRequired: 3, windowPeriods: 2 }),
    ).toThrow(RangeError);
    expect(() => shouldTriggerPenalty([miss], { mode: 'consecutive', missesRequired: 0 })).toThrow(
      RangeError,
    );
  });
});

describe('pickPenalty', () => {
  it('usa la penitencia fija de la regla si sigue activa', () => {
    expect(pickPenalty('p2', ['p1', 'p2'])).toBe('p2');
  });

  it('elige al azar si la regla no tiene una fija o ya no está activa', () => {
    expect(pickPenalty(null, ['p1', 'p2', 'p3'], () => 0.5)).toBe('p2');
    expect(pickPenalty('borrada', ['p1', 'p2'], () => 0.99)).toBe('p2');
  });

  it('devuelve null si no hay penitencias activas', () => {
    expect(pickPenalty(null, [])).toBeNull();
  });
});
