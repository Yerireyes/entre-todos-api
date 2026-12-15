import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../../../config/env.js';
import { JOBS, QUEUES } from '../../../infrastructure/queue/queues.js';

/**
 * Registra el trabajo periódico en Redis. `upsertJobScheduler` es idempotente: aunque haya
 * varias réplicas del worker, existe un solo programador y cada ejecución la toma un solo worker.
 */
@Injectable()
export class ClosePeriodsScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(ClosePeriodsScheduler.name);

  constructor(
    @InjectQueue(QUEUES.periods) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      JOBS.closePeriods,
      { pattern: this.env.CLOSE_PERIODS_CRON, tz: 'UTC' },
      {
        name: JOBS.closePeriods,
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      },
    );
    this.logger.log(`Cierre de periodos programado (${this.env.CLOSE_PERIODS_CRON} UTC)`);
  }
}
