/** Datos de un miembro necesarios para calcular su meta del periodo. */
export interface MemberTargetInput {
  memberId: string;
  /** Capacidad relativa en porcentaje: 100 = adulto, 40 = niño pequeño, 0 = exento. */
  capacityPercent: number;
  /** Meta fija del miembro. `null` = recibe una parte de la meta familiar. */
  targetPoints: number | null;
}

/**
 * Calcula la meta de cada miembro para un periodo.
 *
 * - Un miembro con meta fija conserva su meta.
 * - El resto de la meta familiar (meta familiar - metas fijas) se reparte entre los demás
 *   en proporción a su capacidad, con el método del mayor resto, para que la suma sea exacta.
 * - Sin meta familiar, quien no tiene meta fija queda con meta 0 (no se evalúa).
 * - En un periodo de transición más corto (`share` < 1), la meta familiar y las fijas se
 *   reducen en proporción, redondeadas.
 */
export function computeMemberTargets(
  familyTargetPoints: number | null,
  members: readonly MemberTargetInput[],
  share = 1,
): Map<string, number> {
  assertNonNegativeInteger(familyTargetPoints ?? 0, 'familyTargetPoints');
  if (!(share > 0 && share <= 1)) throw new RangeError(`share fuera de rango: ${share}`);
  const scaled = (points: number) => Math.round(points * share);

  const targets = new Map<string, number>();
  const shared: MemberTargetInput[] = [];
  let fixedTotal = 0;

  for (const member of members) {
    assertNonNegativeInteger(member.capacityPercent, 'capacityPercent');
    if (member.targetPoints !== null) {
      assertNonNegativeInteger(member.targetPoints, 'targetPoints');
      targets.set(member.memberId, scaled(member.targetPoints));
      fixedTotal += scaled(member.targetPoints);
    } else {
      targets.set(member.memberId, 0);
      shared.push(member);
    }
  }

  const remaining = Math.max(0, scaled(familyTargetPoints ?? 0) - fixedTotal);
  for (const [memberId, points] of distributeByCapacity(remaining, shared)) {
    targets.set(memberId, points);
  }
  return targets;
}

/** Reparte `total` puntos en proporción a la capacidad (método del mayor resto). */
export function distributeByCapacity(
  total: number,
  members: readonly Pick<MemberTargetInput, 'memberId' | 'capacityPercent'>[],
): Map<string, number> {
  const result = new Map(members.map((m) => [m.memberId, 0]));
  const totalCapacity = members.reduce((sum, m) => sum + m.capacityPercent, 0);
  if (total === 0 || totalCapacity === 0) return result;

  // Aritmética entera: el resto de la división decide quién recibe los puntos sobrantes,
  // y los empates se resuelven por orden de la lista, así el resultado es determinista.
  const shares = members.map((m, index) => {
    const numerator = total * m.capacityPercent;
    return {
      memberId: m.memberId,
      index,
      floor: Math.floor(numerator / totalCapacity),
      remainder: numerator % totalCapacity,
    };
  });

  let leftover = total - shares.reduce((sum, s) => sum + s.floor, 0);
  const byRemainder = shares.toSorted((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const share of byRemainder) {
    result.set(share.memberId, share.floor + (leftover > 0 ? 1 : 0));
    leftover--;
  }
  return result;
}

export interface PointEntry {
  memberId: string;
  points: number;
}

/** Suma puntos (registros aprobados y ajustes) por miembro. */
export function sumPointsByMember(entries: Iterable<PointEntry>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const { memberId, points } of entries) {
    totals.set(memberId, (totals.get(memberId) ?? 0) + points);
  }
  return totals;
}

export interface MemberPeriodOutcome {
  memberId: string;
  targetPoints: number;
  earnedPoints: number;
  /** Una meta de 0 siempre se cumple. */
  met: boolean;
}

/** Compara lo ganado con la meta de cada miembro. */
export function evaluatePeriod(
  targets: ReadonlyMap<string, number>,
  earned: ReadonlyMap<string, number>,
): MemberPeriodOutcome[] {
  return [...targets].map(([memberId, targetPoints]) => {
    const earnedPoints = earned.get(memberId) ?? 0;
    return { memberId, targetPoints, earnedPoints, met: earnedPoints >= targetPoints };
  });
}

export interface MemberProgress extends MemberPeriodOutcome {
  /** Puntos de registros que esperan aprobación: aún no cuentan. */
  pendingPoints: number;
}

/**
 * Progreso de cada miembro en un periodo que sigue abierto, con las mismas reglas con las que
 * el worker lo cerrará: metas por capacidad y solo puntos aprobados (más ajustes).
 */
export function computePeriodProgress(
  familyTargetPoints: number | null,
  members: readonly MemberTargetInput[],
  earned: Iterable<PointEntry>,
  pending: Iterable<PointEntry>,
  share = 1,
): MemberProgress[] {
  const targets = computeMemberTargets(familyTargetPoints, members, share);
  const pendingByMember = sumPointsByMember(pending);
  return evaluatePeriod(targets, sumPointsByMember(earned)).map((outcome) => ({
    ...outcome,
    pendingPoints: pendingByMember.get(outcome.memberId) ?? 0,
  }));
}

function assertNonNegativeInteger(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${name} debe ser un entero >= 0 (recibido: ${value})`);
  }
}
