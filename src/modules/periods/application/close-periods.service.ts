import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  applyDueChange,
  computeMemberTargets,
  evaluatePeriod,
  pickPenalty,
  previousFamilyPeriod,
  shouldTriggerPenalty,
  sumPointsByMember,
} from '../../../domain/index.js';
import {
  PeriodsRepository,
  type FamilyPeriodSettings,
  type PenaltyToAssign,
  type PeriodContext,
} from './periods.repository.js';

/** Token opcional para inyectar el generador aleatorio (útil en tests). */
export const RANDOM = Symbol('RANDOM');

/** Periodos hacia atrás que se miran para evaluar reglas (la ventana máxima permitida). */
const MAX_HISTORY = 24;

export interface ClosePeriodsSummary {
  familiesChecked: number;
  periodsClosed: number;
  resultsSaved: number;
  penaltiesAssigned: number;
  failedFamilyIds: string[];
}

/**
 * Cierra el periodo recién terminado de cada familia: calcula metas y puntos, guarda el
 * resultado de cada miembro y asigna penitencias según las reglas de la familia.
 *
 * Se ejecuta cada hora porque cada familia tiene su zona horaria. Es idempotente: un periodo
 * ya cerrado se ignora, así que repetir el job no duplica nada.
 *
 * Tras cerrar, aplica el cambio de configuración programado que ya esté en vigor: así el
 * periodo que termina se cierra siempre con las reglas con las que empezó.
 */
@Injectable()
export class ClosePeriodsService {
  private readonly logger = new Logger(ClosePeriodsService.name);

  constructor(
    private readonly repository: PeriodsRepository,
    @Optional() @Inject(RANDOM) private readonly random: () => number = Math.random,
  ) {}

  async closeDuePeriods(now: Date = new Date()): Promise<ClosePeriodsSummary> {
    const summary: ClosePeriodsSummary = {
      familiesChecked: 0,
      periodsClosed: 0,
      resultsSaved: 0,
      penaltiesAssigned: 0,
      failedFamilyIds: [],
    };

    // Una familia con datos raros no debe impedir cerrar las demás.
    for (const family of await this.repository.listFamilies()) {
      summary.familiesChecked++;
      try {
        const saved = await this.closeFamilyPeriod(family, now);
        if (saved && saved.resultsSaved > 0) {
          summary.periodsClosed++;
          summary.resultsSaved += saved.resultsSaved;
          summary.penaltiesAssigned += saved.penaltiesAssigned;
        }
        const applied = applyDueChange(family, now);
        if (applied) {
          await this.repository.applyPendingChange(
            family.id,
            family.pendingChange!.effectiveFrom,
            applied,
          );
        }
      } catch (error) {
        summary.failedFamilyIds.push(family.id);
        this.logger.error(`No se pudo cerrar el periodo de la familia ${family.id}`, error);
      }
    }
    return summary;
  }

  private async closeFamilyPeriod(family: FamilyPeriodSettings, now: Date) {
    const period = previousFamilyPeriod(family, now);
    // La familia no existía durante ese periodo, o es de una configuración ya sustituida (y se
    // cerró antes de aplicar el cambio).
    if (!period || family.createdAt >= period.end) return null;

    const context = await this.repository.loadContext(family.id, period, MAX_HISTORY);
    if (context.alreadyClosed) return null;

    const targets = computeMemberTargets(period.targetPoints, context.members, period.share);
    const outcomes = evaluatePeriod(targets, sumPointsByMember(context.earned));
    const penalties = outcomes
      .filter((outcome) => !outcome.met)
      .flatMap((outcome) => this.penaltiesFor(outcome.memberId, context));

    return this.repository.saveClosure({
      familyId: family.id,
      period: { start: period.start, end: period.end },
      outcomes,
      penalties,
    });
  }

  private penaltiesFor(memberId: string, context: PeriodContext): PenaltyToAssign[] {
    const past = context.history.get(memberId) ?? [];
    return context.rules.flatMap((rule) => {
      const history = [
        ...past.map((result) => ({
          met: result.met,
          triggeredPenalty: result.triggeredRuleIds.includes(rule.id),
        })),
        { met: false, triggeredPenalty: false }, // el periodo que se está cerrando
      ];
      if (!shouldTriggerPenalty(history, rule)) return [];
      const penaltyId = pickPenalty(rule.penaltyId, context.activePenaltyIds, this.random);
      return penaltyId ? [{ memberId, ruleId: rule.id, penaltyId }] : [];
    });
  }
}
