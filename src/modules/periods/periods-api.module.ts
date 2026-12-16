import { Module } from '@nestjs/common';
import { Clock, SystemClock } from '../../infrastructure/time/clock.js';
import { PeriodProgressService } from './application/period-progress.service.js';
import {
  FamilyContextReader,
  PeriodPointsReader,
  TaskLogsRepository,
} from './application/task-logs.ports.js';
import { TaskLogsService } from './application/task-logs.service.js';
import { PeriodsController } from './http/periods.controller.js';
import { TaskLogsController } from './http/task-logs.controller.js';
import { DrizzleFamilyContextReader } from './infrastructure/drizzle-family-context.reader.js';
import { DrizzlePeriodPointsReader } from './infrastructure/drizzle-period-points.reader.js';
import { DrizzleTaskLogsRepository } from './infrastructure/drizzle-task-logs.repository.js';
import { PeriodsModule } from './periods.module.js';

/** Parte del módulo de periodos que solo corre en el proceso HTTP: registros y progreso. */
@Module({
  imports: [PeriodsModule],
  controllers: [TaskLogsController, PeriodsController],
  providers: [
    { provide: FamilyContextReader, useClass: DrizzleFamilyContextReader },
    { provide: TaskLogsRepository, useClass: DrizzleTaskLogsRepository },
    { provide: PeriodPointsReader, useClass: DrizzlePeriodPointsReader },
    { provide: Clock, useClass: SystemClock },
    TaskLogsService,
    PeriodProgressService,
  ],
})
export class PeriodsApiModule {}
