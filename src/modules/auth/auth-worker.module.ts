import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '../../infrastructure/queue/queues.js';
import { ExpiredSessionsCleaner } from './application/ports.js';
import { SessionsCleanupService } from './application/sessions-cleanup.service.js';
import { DrizzleExpiredSessionsCleaner } from './infrastructure/drizzle-expired-sessions.cleaner.js';
import { SessionsCleanupProcessor } from './infrastructure/sessions-cleanup.processor.js';
import { SessionsCleanupScheduler } from './infrastructure/sessions-cleanup.scheduler.js';

/**
 * Parte del módulo de autenticación que solo corre en el worker: la limpieza de sesiones
 * vencidas. No necesita `JWT_SECRET`, por eso no importa `AuthModule`.
 */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.sessions })],
  providers: [
    { provide: ExpiredSessionsCleaner, useClass: DrizzleExpiredSessionsCleaner },
    SessionsCleanupService,
    SessionsCleanupProcessor,
    SessionsCleanupScheduler,
  ],
})
export class AuthWorkerModule {}
