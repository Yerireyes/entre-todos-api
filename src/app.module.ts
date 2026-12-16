import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from './config/config.module.js';
import { DatabaseContextInterceptor } from './infrastructure/database/database-context.interceptor.js';
import { DatabaseModule } from './infrastructure/database/database.module.js';
import { BusinessErrorsFilter } from './infrastructure/http/business-errors.filter.js';
import { createValidationPipe } from './infrastructure/http/validation.js';
import { LoggingModule } from './infrastructure/logging/logging.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { FamiliesModule } from './modules/families/families.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PeriodsApiModule } from './modules/periods/periods-api.module.js';

/** Módulo raíz del proceso HTTP. */
@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    // Rol restringido y contexto por petición: Row-Level Security (ADR 0006).
    DatabaseModule.forRoot({ restricted: true }),
    QueueModule,
    AuthModule,
    HealthModule,
    CatalogModule,
    FamiliesModule,
    PeriodsApiModule,
    // Próximos: PenaltiesModule
  ],
  providers: [
    // Valida cada parámetro con el esquema declarado en su decorador: @Body({ schema }).
    { provide: APP_PIPE, useFactory: createValidationPipe },
    // Traduce los errores de negocio de cualquier módulo (`BusinessError`) a su estado HTTP.
    { provide: APP_FILTER, useClass: BusinessErrorsFilter },
    // Cada petición autenticada corre en una transacción con su `app.user_id`.
    { provide: APP_INTERCEPTOR, useClass: DatabaseContextInterceptor },
  ],
})
export class AppModule {}
