import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { JOBS, QUEUES } from '../../../infrastructure/queue/queues.js';
import { SessionsCleanupService } from '../application/sessions-cleanup.service.js';

/** Consume la cola `sessions`. Solo se registra en el proceso worker. */
@Processor(QUEUES.sessions)
export class SessionsCleanupProcessor extends WorkerHost {
  private readonly logger = new Logger(SessionsCleanupProcessor.name);

  constructor(private readonly cleanup: SessionsCleanupService) {
    super();
  }

  async process(job: Job): Promise<{ deleted: number }> {
    if (job.name !== JOBS.cleanSessions) {
      throw new Error(`Trabajo desconocido en la cola ${QUEUES.sessions}: ${job.name}`);
    }
    const deleted = await this.cleanup.purgeExpired(new Date());
    this.logger.log(`Sesiones vencidas borradas: ${deleted}`);
    return { deleted };
  }
}
