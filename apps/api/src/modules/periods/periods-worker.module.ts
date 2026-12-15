import { Module } from '@nestjs/common';
import { ClosePeriodsProcessor } from './infrastructure/close-periods.processor.js';
import { ClosePeriodsScheduler } from './infrastructure/close-periods.scheduler.js';
import { PeriodsModule } from './periods.module.js';

/** Parte del módulo de periodos que solo corre en el proceso worker. */
@Module({
  imports: [PeriodsModule],
  providers: [ClosePeriodsProcessor, ClosePeriodsScheduler],
})
export class PeriodsWorkerModule {}
