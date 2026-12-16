import { describe, expect, it } from 'vitest';
import {
  computeMemberTargets,
  computePeriodProgress,
  distributeByCapacity,
  evaluatePeriod,
  sumPointsByMember,
} from './scoring.js';

describe('distributeByCapacity', () => {
  it('reparte en proporción a la capacidad y la suma es exacta', () => {
    const result = distributeByCapacity(100, [
      { memberId: 'mama', capacityPercent: 100 },
      { memberId: 'papa', capacityPercent: 100 },
      { memberId: 'nino', capacityPercent: 40 },
    ]);
    // 41.67 / 41.67 / 16.67 → sobran 2 puntos; empate de restos → se resuelve por orden
    expect(Object.fromEntries(result)).toEqual({ mama: 42, papa: 42, nino: 16 });
    expect([...result.values()].reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('da 0 a quien tiene capacidad 0', () => {
    const result = distributeByCapacity(50, [
      { memberId: 'a', capacityPercent: 100 },
      { memberId: 'bebe', capacityPercent: 0 },
    ]);
    expect(Object.fromEntries(result)).toEqual({ a: 50, bebe: 0 });
  });

  it('no falla sin miembros ni capacidad', () => {
    expect(distributeByCapacity(30, []).size).toBe(0);
    expect(distributeByCapacity(30, [{ memberId: 'a', capacityPercent: 0 }]).get('a')).toBe(0);
  });
});

describe('computeMemberTargets', () => {
  it('respeta metas fijas y reparte el resto de la meta familiar', () => {
    const targets = computeMemberTargets(150, [
      { memberId: 'mama', capacityPercent: 100, targetPoints: 50 },
      { memberId: 'papa', capacityPercent: 100, targetPoints: null },
      { memberId: 'nino', capacityPercent: 25, targetPoints: null },
    ]);
    expect(Object.fromEntries(targets)).toEqual({ mama: 50, papa: 80, nino: 20 });
  });

  it('sin meta familiar, quien no tiene meta fija queda en 0', () => {
    const targets = computeMemberTargets(null, [
      { memberId: 'a', capacityPercent: 100, targetPoints: 30 },
      { memberId: 'b', capacityPercent: 100, targetPoints: null },
    ]);
    expect(Object.fromEntries(targets)).toEqual({ a: 30, b: 0 });
  });

  it('si las metas fijas superan la familiar, el resto queda en 0', () => {
    const targets = computeMemberTargets(40, [
      { memberId: 'a', capacityPercent: 100, targetPoints: 60 },
      { memberId: 'b', capacityPercent: 100, targetPoints: null },
    ]);
    expect(targets.get('b')).toBe(0);
  });

  it('rechaza valores inválidos', () => {
    expect(() => computeMemberTargets(-1, [])).toThrow(RangeError);
    expect(() =>
      computeMemberTargets(10, [{ memberId: 'a', capacityPercent: 1.5, targetPoints: null }]),
    ).toThrow(RangeError);
  });
});

describe('evaluatePeriod', () => {
  it('compara lo ganado con la meta; meta 0 siempre se cumple', () => {
    const earned = sumPointsByMember([
      { memberId: 'a', points: 10 },
      { memberId: 'a', points: 15 },
      { memberId: 'b', points: 5 },
    ]);
    const outcomes = evaluatePeriod(
      new Map([
        ['a', 25],
        ['b', 20],
        ['c', 0],
      ]),
      earned,
    );
    expect(outcomes).toEqual([
      { memberId: 'a', targetPoints: 25, earnedPoints: 25, met: true },
      { memberId: 'b', targetPoints: 20, earnedPoints: 5, met: false },
      { memberId: 'c', targetPoints: 0, earnedPoints: 0, met: true },
    ]);
  });
});

describe('computePeriodProgress', () => {
  it('meta por capacidad, solo cuenta lo aprobado y separa lo pendiente', () => {
    const progress = computePeriodProgress(
      70,
      [
        { memberId: 'mama', capacityPercent: 100, targetPoints: null },
        { memberId: 'nino', capacityPercent: 40, targetPoints: null },
      ],
      [
        { memberId: 'mama', points: 30 },
        { memberId: 'mama', points: 25 },
      ],
      [{ memberId: 'nino', points: 4 }],
    );
    expect(progress).toEqual([
      { memberId: 'mama', targetPoints: 50, earnedPoints: 55, pendingPoints: 0, met: true },
      { memberId: 'nino', targetPoints: 20, earnedPoints: 0, pendingPoints: 4, met: false },
    ]);
  });
});
