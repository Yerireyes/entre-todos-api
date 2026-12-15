import type {
  MemberPeriodOutcome,
  MemberTargetInput,
  PenaltyRule,
  PeriodBounds,
  PeriodType,
  PointEntry,
  WeekStartsOn,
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
}

export interface FamilyPeriodSettings {
  id: string;
  timezone: string;
  weekStartsOn: WeekStartsOn;
  periodType: PeriodType;
  periodAnchor: Date | null;
  targetPoints: number | null;
  createdAt: Date;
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
