import { Injectable } from '@nestjs/common';
import { NotFamilyAdminError } from '../../../application/errors.js';
import type {
  CreatePenaltyBody,
  CreatePenaltyRuleBody,
  Penalty,
  PenaltyList,
  PenaltyRule,
  PenaltyRuleList,
  UpdatePenaltyBody,
  UpdatePenaltyRuleBody,
} from '../../../contracts/index.js';
import { canManageFamily, changePenaltyRule } from '../../../domain/index.js';
import { requireFamilyContext } from './family-context.js';
import {
  InvalidPenaltyRuleError,
  PenaltyNameTakenError,
  PenaltyNotFoundError,
  PenaltyRuleNotFoundError,
} from './penalty-catalog.errors.js';
import {
  DuplicatePenaltyNameError,
  PenaltyCatalogRepository,
  type PenaltyRecord,
  type PenaltyRuleRecord,
} from './penalty-catalog.ports.js';
import { FamilyContextReader } from './task-logs.ports.js';

/**
 * Catálogo de penitencias de la familia y reglas que las disparan al cerrar un periodo. Cualquier
 * miembro las ve; solo un admin las cambia (`canManageFamily`). Ni penitencias ni reglas se
 * borran: las asignadas las siguen mostrando, así que se desactivan. Un cambio vale desde el
 * próximo cierre.
 */
@Injectable()
export class PenaltyCatalogService {
  constructor(
    private readonly families: FamilyContextReader,
    private readonly catalog: PenaltyCatalogRepository,
  ) {}

  async listPenalties(userId: string, familyId: string): Promise<PenaltyList> {
    await requireFamilyContext(this.families, userId, familyId);
    const penalties = await this.catalog.listPenalties(familyId);
    return { penalties: penalties.map(toPenalty) };
  }

  async createPenalty(userId: string, familyId: string, body: CreatePenaltyBody): Promise<Penalty> {
    await this.requireAdmin(userId, familyId);
    return toPenalty(await uniquePenaltyName(() => this.catalog.createPenalty(familyId, body)));
  }

  /** Edita una penitencia, también para desactivarla o reactivarla. */
  async updatePenalty(
    userId: string,
    familyId: string,
    penaltyId: string,
    body: UpdatePenaltyBody,
  ): Promise<Penalty> {
    await this.requireAdmin(userId, familyId);
    const penalty = await uniquePenaltyName(() =>
      this.catalog.updatePenalty(familyId, penaltyId, body),
    );
    if (!penalty) throw new PenaltyNotFoundError();
    return toPenalty(penalty);
  }

  async listRules(userId: string, familyId: string): Promise<PenaltyRuleList> {
    await requireFamilyContext(this.families, userId, familyId);
    const rules = await this.catalog.listRules(familyId);
    return { rules: rules.map(toRule) };
  }

  async createRule(
    userId: string,
    familyId: string,
    body: CreatePenaltyRuleBody,
  ): Promise<PenaltyRule> {
    await this.requireAdmin(userId, familyId);
    await this.assertPenalty(familyId, body.penaltyId);
    return toRule(await this.catalog.createRule(familyId, body));
  }

  /** Edita una regla, también para desactivarla o reactivarla. */
  async updateRule(
    userId: string,
    familyId: string,
    ruleId: string,
    body: UpdatePenaltyRuleBody,
  ): Promise<PenaltyRule> {
    await this.requireAdmin(userId, familyId);
    if (body.penaltyId) await this.assertPenalty(familyId, body.penaltyId);
    const { mode, missesRequired, windowPeriods, ...rest } = body;
    const rule = await this.catalog.updateRule(familyId, ruleId, (current) => {
      // Con la regla bloqueada: dos ediciones a la vez no pueden dejar una combinación inválida.
      const shape = changePenaltyRule(current, { mode, missesRequired, windowPeriods });
      if (!shape) throw new InvalidPenaltyRuleError();
      return { ...rest, ...shape };
    });
    if (!rule) throw new PenaltyRuleNotFoundError();
    return toRule(rule);
  }

  /**
   * @throws FamilyNotFoundError si no existe o el usuario no es miembro activo (404).
   * @throws NotFamilyAdminError si es miembro pero no admin (403).
   */
  private async requireAdmin(userId: string, familyId: string): Promise<void> {
    const { actor } = await requireFamilyContext(this.families, userId, familyId);
    if (!canManageFamily(actor)) throw new NotFamilyAdminError();
  }

  /** Las penitencias no se borran, así que basta con comprobarla antes de guardar. */
  private async assertPenalty(familyId: string, penaltyId: string | null): Promise<void> {
    if (penaltyId && !(await this.catalog.hasPenalty(familyId, penaltyId))) {
      throw new PenaltyNotFoundError();
    }
  }
}

/** La unicidad del nombre la garantiza la BD: dos altas simultáneas no pueden colarse. */
async function uniquePenaltyName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof DuplicatePenaltyNameError) throw new PenaltyNameTakenError();
    throw error;
  }
}

function toPenalty({ id, name, description, isDefault, active }: PenaltyRecord): Penalty {
  return { id, name, description, isDefault, active };
}

function toRule(rule: PenaltyRuleRecord): PenaltyRule {
  return {
    id: rule.id,
    name: rule.name,
    mode: rule.mode,
    missesRequired: rule.missesRequired,
    windowPeriods: rule.windowPeriods,
    penalty: rule.penalty && { ...rule.penalty },
    active: rule.active,
  };
}
