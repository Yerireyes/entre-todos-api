import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { AuthWorkerModule } from './modules/auth/auth-worker.module.js';
import { PeriodsWorkerModule } from './modules/periods/periods-worker.module.js';

/** Módulo raíz del proceso worker: sin HTTP, solo consumidores de colas y programadores. */
@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    // Sin rol restringido: el worker trabaja con todas las familias.
    DatabaseModule.forRoot({ restricted: false }),
    QueueModule,
    PeriodsWorkerModule,
    AuthWorkerModule,
  ],
})
export class WorkerModule {}
