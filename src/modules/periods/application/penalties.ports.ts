/** Puerto de las penitencias asignadas. Drizzle lo implementa y los tests usan un doble. */
import type { PageCursor } from '../../../contracts/index.js';
import type { PenaltyAssignmentStatus, PenaltyResolution } from '../../../domain/index.js';

export interface PenaltyAssignmentRecord {
  id: string;
  memberId: string;
  penalty: { id: string; name: string; description: string | null };
  ruleName: string | null;
  period: { start: Date; end: Date } | null;
  status: PenaltyAssignmentStatus;
  dueAt: Date | null;
  resolvedAt: Date | null;
  resolvedByMemberId: string | null;
  note: string | null;
  createdAt: Date;
}

export interface PenaltyAssignmentFilter {
  status?: PenaltyAssignmentStatus;
  memberId?: string;
}

export interface PenaltyResolutionChange {
  status: PenaltyResolution;
  note: string | null;
  resolvedByMemberId: string;
  resolvedAt: Date;
}

/** Comprobación con la penitencia ya bloqueada. Lanza un error para cancelar. */
export type PenaltyResolutionGuard = (assignment: {
  memberId: string;
  status: PenaltyAssignmentStatus;
}) => void;

export abstract class PenaltyAssignmentsRepository {
  /** De la más reciente a la más antigua (`createdAt` y, a igualdad, `id`), después de `after`. */
  abstract list(
    familyId: string,
    filter: PenaltyAssignmentFilter,
    after: PageCursor | null,
    limit: number,
  ): Promise<PenaltyAssignmentRecord[]>;
  /**
   * Resuelve la penitencia de forma atómica: la bloquea, ejecuta `guard` con su estado actual y
   * guarda la resolución. Devuelve `null` si no es de la familia.
   */
  abstract resolve(
    familyId: string,
    assignmentId: string,
    guard: PenaltyResolutionGuard,
    change: PenaltyResolutionChange,
  ): Promise<PenaltyAssignmentRecord | null>;
}
