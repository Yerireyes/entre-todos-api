import { Module } from '@nestjs/common';
import { ClosePeriodsService } from './application/close-periods.service.js';
import { PeriodsRepository } from './application/periods.repository.js';
import { DrizzlePeriodsRepository } from './infrastructure/drizzle-periods.repository.js';

/** Lógica de periodos, disponible para la API (consultas) y el worker (cierre). */
@Module({
  providers: [
    ClosePeriodsService,
    { provide: PeriodsRepository, useClass: DrizzlePeriodsRepository },
  ],
  exports: [ClosePeriodsService],
})
export class PeriodsModule {}
