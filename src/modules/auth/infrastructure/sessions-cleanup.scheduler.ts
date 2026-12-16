import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../../../config/env.js';
import { JOBS, QUEUES } from '../../../infrastructure/queue/queues.js';

/**
 * Registra la limpieza periódica en Redis. `upsertJobScheduler` es idempotente: aunque haya
 * varias réplicas del worker, existe un solo programador y cada ejecución la toma un solo worker.
 */
@Injectable()
export class SessionsCleanupScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(SessionsCleanupScheduler.name);

  constructor(
    @InjectQueue(QUEUES.sessions) private readonly queue: Queue,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      JOBS.cleanSessions,
      { pattern: this.env.SESSIONS_CLEANUP_CRON, tz: 'UTC' },
      {
        name: JOBS.cleanSessions,
        opts: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 60_000 },
          removeOnComplete: 30,
          removeOnFail: 100,
        },
      },
    );
    this.logger.log(
      `Limpieza de sesiones vencidas programada (${this.env.SESSIONS_CLEANUP_CRON} UTC)`,
    );
  }
}
