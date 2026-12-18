/**
 * Puerto del catálogo de penitencias y de las reglas que las disparan. Drizzle lo implementa y
 * los tests usan un doble en memoria.
 */
import type { PenaltyRuleMode, PenaltyRuleShape } from '../../../domain/index.js';

export interface PenaltyRecord {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  active: boolean;
}

export interface NewPenalty {
  name: string;
  description: string | null;
}

/** Cambios de una penitencia; un campo ausente no se toca. */
export interface PenaltyPatch {
  name?: string;
  description?: string | null;
  active?: boolean;
}

export interface PenaltyRuleRecord {
  id: string;
  name: string;
  mode: PenaltyRuleMode;
  missesRequired: number;
  windowPeriods: number | null;
  /** La penitencia fija, con su estado; `null` = una al azar. */
  penalty: { id: string; name: string; active: boolean } | null;
  active: boolean;
}

export interface NewPenaltyRule extends PenaltyRuleShape {
  name: string;
  penaltyId: string | null;
}

/** Cambios de una regla; un campo ausente no se toca. */
export interface PenaltyRulePatch extends Partial<PenaltyRuleShape> {
  name?: string;
  penaltyId?: string | null;
  active?: boolean;
}

/** La BD rechazó la penitencia: la familia ya tiene otra con ese nombre. */
export class DuplicatePenaltyNameError extends Error {
  constructor() {
    super('La familia ya tiene una penitencia con ese nombre');
  }
}

export abstract class PenaltyCatalogRepository {
  /** Activas e inactivas: primero las del catálogo base, por nombre; luego las propias, de la más antigua a la más nueva. */
  abstract listPenalties(familyId: string): Promise<PenaltyRecord[]>;
  abstract hasPenalty(familyId: string, penaltyId: string): Promise<boolean>;
  /** @throws DuplicatePenaltyNameError si el nombre ya existe en la familia. */
  abstract createPenalty(familyId: string, penalty: NewPenalty): Promise<PenaltyRecord>;
  /**
   * Devuelve `null` si la penitencia no pertenece a la familia.
   * @throws DuplicatePenaltyNameError si el nombre nuevo ya existe en la familia.
   */
  abstract updatePenalty(
    familyId: string,
    penaltyId: string,
    patch: PenaltyPatch,
  ): Promise<PenaltyRecord | null>;

  /** Activas e inactivas, de la más antigua a la más nueva. */
  abstract listRules(familyId: string): Promise<PenaltyRuleRecord[]>;
  abstract createRule(familyId: string, rule: NewPenaltyRule): Promise<PenaltyRuleRecord>;
  /**
   * Bloquea la regla, pide a `decide` los cambios a partir de cómo está guardada (puede lanzar
   * para rechazarlos) y los guarda. Devuelve `null` si la regla no pertenece a la familia.
   */
  abstract updateRule(
    familyId: string,
    ruleId: string,
    decide: (current: PenaltyRuleShape) => PenaltyRulePatch,
  ): Promise<PenaltyRuleRecord | null>;
}
