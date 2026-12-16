/** Puerto del historial de periodos cerrados. Drizzle lo implementa y los tests usan un doble. */
import type { MemberRole, PenaltyAssignmentStatus, PeriodBounds } from '../../../domain/index.js';

/** Resultado de un miembro en un periodo cerrado, con las penitencias que le asignó. */
export interface MemberResultRecord {
  periodStart: Date;
  memberId: string;
  /** Rol y antigüedad del miembro, para presentarlos en el orden de la familia. */
  role: MemberRole;
  createdAt: Date;
  targetPoints: number;
  earnedPoints: number;
  met: boolean;
  penalties: Array<{ id: string; name: string; status: PenaltyAssignmentStatus }>;
}

export abstract class ClosedPeriodsReader {
  /** Periodos cerrados de la familia que empiezan antes de `before`, del más reciente al más antiguo. */
  abstract listPeriods(
    familyId: string,
    before: Date | null,
    limit: number,
  ): Promise<PeriodBounds[]>;
  /** Resultados de los periodos que empiezan en `periodStarts`. */
  abstract listResults(familyId: string, periodStarts: Date[]): Promise<MemberResultRecord[]>;
}
