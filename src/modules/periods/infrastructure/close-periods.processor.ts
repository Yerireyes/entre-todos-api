import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { JOBS, QUEUES } from '../../../infrastructure/queue/queues.js';
import {
  ClosePeriodsService,
  type ClosePeriodsSummary,
} from '../application/close-periods.service.js';

/** Consume la cola `periods`. Solo se registra en el proceso worker. */
@Processor(QUEUES.periods)
export class ClosePeriodsProcessor extends WorkerHost {
  private readonly logger = new Logger(ClosePeriodsProcessor.name);

  constructor(private readonly closePeriods: ClosePeriodsService) {
    super();
  }

  async process(job: Job): Promise<ClosePeriodsSummary> {
    if (job.name !== JOBS.closePeriods) {
      throw new Error(`Trabajo desconocido en la cola ${QUEUES.periods}: ${job.name}`);
    }
    const summary = await this.closePeriods.closeDuePeriods(new Date());
    this.logger.log(
      `Periodos cerrados: ${summary.periodsClosed} de ${summary.familiesChecked} familias, ` +
        `${summary.penaltiesAssigned} penitencias asignadas`,
    );
    if (summary.failedFamilyIds.length > 0) {
      // Falla el job para que BullMQ lo reintente; lo ya cerrado no se repite (idempotente).
      throw new Error(`Familias con error: ${summary.failedFamilyIds.join(', ')}`);
    }
    return summary;
  }
}
