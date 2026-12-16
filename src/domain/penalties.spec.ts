import { describe, expect, it } from 'vitest';
import {
  checkPenaltyResolution,
  pickPenalty,
  shouldTriggerPenalty,
  type PeriodHistoryEntry,
} from './penalties.js';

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

describe('checkPenaltyResolution', () => {
  const admin = { memberId: 'admin', role: 'admin' as const };
  const adult = { memberId: 'adult', role: 'adult' as const };
  const child = { memberId: 'child', role: 'child' as const };
  const ofChild = { memberId: 'child', status: 'pending' as const };

  it('un adulto la da por cumplida; perdonarla es solo de un admin', () => {
    expect(checkPenaltyResolution(adult, ofChild, 'done')).toBeNull();
    expect(checkPenaltyResolution(adult, ofChild, 'forgiven')).toBe('cannot_resolve_penalty');
    expect(checkPenaltyResolution(admin, ofChild, 'forgiven')).toBeNull();
  });

  it('un niño no resuelve, y nadie resuelve las suyas (tampoco un admin)', () => {
    const ofAdult = { memberId: 'adult', status: 'pending' as const };
    expect(checkPenaltyResolution(child, ofAdult, 'done')).toBe('cannot_resolve_penalty');
    expect(checkPenaltyResolution(adult, ofAdult, 'done')).toBe('cannot_resolve_penalty');
    const ofAdmin = { memberId: 'admin', status: 'pending' as const };
    expect(checkPenaltyResolution(admin, ofAdmin, 'forgiven')).toBe('cannot_resolve_penalty');
  });

  it('una penitencia ya resuelta no se vuelve a resolver', () => {
    for (const status of ['done', 'forgiven'] as const) {
      expect(checkPenaltyResolution(admin, { memberId: 'child', status }, 'done')).toBe(
        'penalty_already_resolved',
      );
    }
  });
});
