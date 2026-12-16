/** Puerto de los ajustes de puntos. Drizzle lo implementa y los tests usan un doble. */
import type { PageCursor } from '../../../contracts/index.js';

export interface PointAdjustmentRecord {
  id: string;
  memberId: string;
  points: number;
  reason: string;
  effectiveAt: Date;
  createdByMemberId: string | null;
  createdAt: Date;
}

export type NewPointAdjustment = Omit<PointAdjustmentRecord, 'id' | 'createdAt'> & {
  createdByMemberId: string;
};

export abstract class PointAdjustmentsRepository {
  /** El miembro en la familia; `null` si no es de ella. */
  abstract findMember(familyId: string, memberId: string): Promise<{ active: boolean } | null>;
  abstract create(familyId: string, adjustment: NewPointAdjustment): Promise<PointAdjustmentRecord>;
  /** Del más reciente al más antiguo (`effectiveAt` y, a igualdad, `id`), después de `after`. */
  abstract list(
    familyId: string,
    filter: { memberId?: string },
    after: PageCursor | null,
    limit: number,
  ): Promise<PointAdjustmentRecord[]>;
}
