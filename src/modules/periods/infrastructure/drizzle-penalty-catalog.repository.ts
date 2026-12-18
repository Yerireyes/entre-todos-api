import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, type SQL } from 'drizzle-orm';
import type { PenaltyRuleShape } from '../../../domain/index.js';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../infrastructure/database/errors.js';
import { definedOnly } from '../../../infrastructure/database/patch.js';
import { penalties, penaltyRules } from '../../../infrastructure/database/schema.js';
import {
  DuplicatePenaltyNameError,
  PenaltyCatalogRepository,
  type NewPenalty,
  type NewPenaltyRule,
  type PenaltyPatch,
  type PenaltyRecord,
  type PenaltyRulePatch,
  type PenaltyRuleRecord,
} from '../application/penalty-catalog.ports.js';

const penaltyColumns = {
  id: penalties.id,
  name: penalties.name,
  description: penalties.description,
  isDefault: penalties.isDefault,
  active: penalties.active,
};

@Injectable()
export class DrizzlePenaltyCatalogRepository extends PenaltyCatalogRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  listPenalties(familyId: string): Promise<PenaltyRecord[]> {
    return (
      this.db
        .select(penaltyColumns)
        .from(penalties)
        .where(eq(penalties.familyId, familyId))
        // Las del catálogo base se insertan juntas (mismo `createdAt`): entre ellas, por nombre.
        .orderBy(
          desc(penalties.isDefault),
          asc(penalties.createdAt),
          asc(penalties.name),
          asc(penalties.id),
        )
    );
  }

  async hasPenalty(familyId: string, penaltyId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: penalties.id })
      .from(penalties)
      .where(and(eq(penalties.id, penaltyId), eq(penalties.familyId, familyId)))
      .limit(1);
    return row !== undefined;
  }

  async createPenalty(familyId: string, penalty: NewPenalty): Promise<PenaltyRecord> {
    const [created] = await withUniqueName(() =>
      this.db
        .insert(penalties)
        .values({ ...penalty, familyId })
        .returning(penaltyColumns),
    );
    return created!;
  }

  async updatePenalty(
    familyId: string,
    penaltyId: string,
    patch: PenaltyPatch,
  ): Promise<PenaltyRecord | null> {
    const [updated] = await withUniqueName(() =>
      this.db
        .update(penalties)
        .set(definedOnly(patch))
        .where(and(eq(penalties.id, penaltyId), eq(penalties.familyId, familyId)))
        .returning(penaltyColumns),
    );
    return updated ?? null;
  }

  listRules(familyId: string): Promise<PenaltyRuleRecord[]> {
    return selectRules(this.db, eq(penaltyRules.familyId, familyId));
  }

  async createRule(familyId: string, rule: NewPenaltyRule): Promise<PenaltyRuleRecord> {
    const [created] = await this.db
      .insert(penaltyRules)
      .values({ ...rule, familyId })
      .returning({ id: penaltyRules.id });
    const [record] = await selectRules(this.db, eq(penaltyRules.id, created!.id));
    return record!;
  }

  updateRule(
    familyId: string,
    ruleId: string,
    decide: (current: PenaltyRuleShape) => PenaltyRulePatch,
  ): Promise<PenaltyRuleRecord | null> {
    return this.db.transaction(async (tx) => {
      // Bloquea la regla: otra edición simultánea espera y decide sobre lo que esta guardó.
      const [current] = await tx
        .select({
          mode: penaltyRules.mode,
          missesRequired: penaltyRules.missesRequired,
          windowPeriods: penaltyRules.windowPeriods,
        })
        .from(penaltyRules)
        .where(and(eq(penaltyRules.id, ruleId), eq(penaltyRules.familyId, familyId)))
        .for('update');
      if (!current) return null;

      await tx
        .update(penaltyRules)
        .set(definedOnly(decide(current)))
        .where(eq(penaltyRules.id, ruleId));
      const [record] = await selectRules(tx, eq(penaltyRules.id, ruleId));
      return record!;
    });
  }
}

/** Reglas con su penitencia fija (nombre y si sigue activa), de la más antigua a la más nueva. */
async function selectRules(db: DbExecutor, where: SQL): Promise<PenaltyRuleRecord[]> {
  const rows = await db
    .select({
      id: penaltyRules.id,
      name: penaltyRules.name,
      mode: penaltyRules.mode,
      missesRequired: penaltyRules.missesRequired,
      windowPeriods: penaltyRules.windowPeriods,
      active: penaltyRules.active,
      penaltyId: penalties.id,
      penaltyName: penalties.name,
      penaltyActive: penalties.active,
    })
    .from(penaltyRules)
    .leftJoin(penalties, eq(penalties.id, penaltyRules.penaltyId))
    .where(where)
    .orderBy(asc(penaltyRules.createdAt), asc(penaltyRules.name), asc(penaltyRules.id));
  return rows.map(({ penaltyId, penaltyName, penaltyActive, ...rule }) => ({
    ...rule,
    penalty:
      penaltyId === null ? null : { id: penaltyId, name: penaltyName!, active: penaltyActive! },
  }));
}

/** Traduce la violación de `penalties_family_name_lower_key` al error del puerto. */
async function withUniqueName<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicatePenaltyNameError();
    throw error;
  }
}
