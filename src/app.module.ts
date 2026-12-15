import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PeriodsModule } from './modules/periods/periods.module.js';

/** Módulo raíz del proceso HTTP. */
@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    DatabaseModule,
    QueueModule,
    HealthModule,
    CatalogModule,
    PeriodsModule,
    // Próximos: AuthModule, FamiliesModule, MembersModule, TasksModule, TaskLogsModule, PenaltiesModule
  ],
})
export class AppModule {}
