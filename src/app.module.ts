import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { BusinessErrorsFilter } from './infrastructure/http/business-errors.filter.js';
import { createValidationPipe } from './infrastructure/http/validation.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { FamiliesModule } from './modules/families/families.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PeriodsModule } from './modules/periods/periods.module.js';

/** Módulo raíz del proceso HTTP. */
@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    DatabaseModule,
    QueueModule,
    AuthModule,
    HealthModule,
    CatalogModule,
    FamiliesModule,
    PeriodsModule,
    // Próximos: MembersModule, TasksModule, TaskLogsModule, PenaltiesModule
  ],
  providers: [
    // Valida cada parámetro con el esquema declarado en su decorador: @Body({ schema }).
    { provide: APP_PIPE, useFactory: createValidationPipe },
    // Traduce los errores de negocio de cualquier módulo (`BusinessError`) a su estado HTTP.
    { provide: APP_FILTER, useClass: BusinessErrorsFilter },
  ],
})
export class AppModule {}
