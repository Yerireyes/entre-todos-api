import type {
  AppliedPeriodChange,
  FamilyPeriodState,
  MemberPeriodOutcome,
  MemberTargetInput,
  PenaltyRule,
  PeriodBounds,
  PointEntry,
} from '../../../domain/index.js';

/**
 * Puerto (interfaz) de persistencia del módulo de periodos. El servicio de aplicación depende
 * de esta abstracción, no de Drizzle: se puede probar con un repositorio en memoria y cambiar
 * la implementación sin tocar la lógica.
 */
export abstract class PeriodsRepository {
  abstract listFamilies(): Promise<FamilyPeriodSettings[]>;

  /** Todo lo necesario para cerrar un periodo de una familia, en una sola lectura. */
  abstract loadContext(
    familyId: string,
    period: PeriodBounds,
    historyLength: number,
  ): Promise<PeriodContext>;

  /** Guarda resultados y penitencias de forma atómica e idempotente. */
  abstract saveClosure(closure: PeriodClosure): Promise<ClosureSaved>;

  /**
   * Aplica el cambio programado que vencía en `effectiveFrom`: guarda la configuración nueva y
   * borra el cambio. Si entretanto el cambio programado ya no es ese, no hace nada.
   */
  abstract applyPendingChange(
    familyId: string,
    effectiveFrom: Date,
    applied: AppliedPeriodChange,
  ): Promise<void>;
}

export interface FamilyPeriodSettings extends FamilyPeriodState {
  id: string;
}

export interface ActivePenaltyRule extends PenaltyRule {
  id: string;
  penaltyId: string | null;
}

export interface PastPeriodResult {
  met: boolean;
  /** Reglas que ya dispararon una penitencia por ese periodo. */
  triggeredRuleIds: string[];
}

export interface PeriodContext {
  /** El periodo ya se cerró antes (el job se repitió): no hay nada que hacer. */
  alreadyClosed: boolean;
  members: MemberTargetInput[];
  /** Puntos aprobados y ajustes del periodo. */
  earned: PointEntry[];
  rules: ActivePenaltyRule[];
  activePenaltyIds: string[];
  /** Resultados anteriores de cada miembro, del más antiguo al más reciente. */
  history: Map<string, PastPeriodResult[]>;
}

export interface PenaltyToAssign {
  memberId: string;
  ruleId: string;
  penaltyId: string;
}

export interface PeriodClosure {
  familyId: string;
  period: PeriodBounds;
  outcomes: MemberPeriodOutcome[];
  penalties: PenaltyToAssign[];
}

export interface ClosureSaved {
  resultsSaved: number;
  penaltiesAssigned: number;
}
