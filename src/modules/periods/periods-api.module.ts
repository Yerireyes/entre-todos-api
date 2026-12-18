import { Module } from '@nestjs/common';
import { Clock, SystemClock } from '../../infrastructure/time/clock.js';
import { ClosedPeriodsReader } from './application/closed-periods.ports.js';
import { ClosedPeriodsService } from './application/closed-periods.service.js';
import { PenaltyAssignmentsRepository } from './application/penalties.ports.js';
import { PenaltiesService } from './application/penalties.service.js';
import { PenaltyCatalogRepository } from './application/penalty-catalog.ports.js';
import { PenaltyCatalogService } from './application/penalty-catalog.service.js';
import { PeriodProgressService } from './application/period-progress.service.js';
import { PointAdjustmentsRepository } from './application/point-adjustments.ports.js';
import { PointAdjustmentsService } from './application/point-adjustments.service.js';
import {
  FamilyContextReader,
  PeriodPointsReader,
  TaskLogsRepository,
} from './application/task-logs.ports.js';
import { TaskLogsService } from './application/task-logs.service.js';
import { PenaltiesController } from './http/penalties.controller.js';
import { PenaltyCatalogController } from './http/penalty-catalog.controller.js';
import { PeriodsController } from './http/periods.controller.js';
import { PointAdjustmentsController } from './http/point-adjustments.controller.js';
import { TaskLogsController } from './http/task-logs.controller.js';
import { DrizzleClosedPeriodsReader } from './infrastructure/drizzle-closed-periods.reader.js';
import { DrizzleFamilyContextReader } from './infrastructure/drizzle-family-context.reader.js';
import { DrizzlePenaltyAssignmentsRepository } from './infrastructure/drizzle-penalty-assignments.repository.js';
import { DrizzlePenaltyCatalogRepository } from './infrastructure/drizzle-penalty-catalog.repository.js';
import { DrizzlePeriodPointsReader } from './infrastructure/drizzle-period-points.reader.js';
import { DrizzlePointAdjustmentsRepository } from './infrastructure/drizzle-point-adjustments.repository.js';
import { DrizzleTaskLogsRepository } from './infrastructure/drizzle-task-logs.repository.js';
import { PeriodsModule } from './periods.module.js';

/** Parte del módulo de periodos que solo corre en el proceso HTTP: registros, progreso, historial, penitencias (asignadas y catálogo con reglas) y ajustes de puntos. */
@Module({
  imports: [PeriodsModule],
  controllers: [
    TaskLogsController,
    PeriodsController,
    PenaltiesController,
    PenaltyCatalogController,
    PointAdjustmentsController,
  ],
  providers: [
    { provide: FamilyContextReader, useClass: DrizzleFamilyContextReader },
    { provide: TaskLogsRepository, useClass: DrizzleTaskLogsRepository },
    { provide: PeriodPointsReader, useClass: DrizzlePeriodPointsReader },
    { provide: PenaltyAssignmentsRepository, useClass: DrizzlePenaltyAssignmentsRepository },
    { provide: PenaltyCatalogRepository, useClass: DrizzlePenaltyCatalogRepository },
    { provide: ClosedPeriodsReader, useClass: DrizzleClosedPeriodsReader },
    { provide: PointAdjustmentsRepository, useClass: DrizzlePointAdjustmentsRepository },
    { provide: Clock, useClass: SystemClock },
    TaskLogsService,
    PeriodProgressService,
    PenaltiesService,
    PenaltyCatalogService,
    ClosedPeriodsService,
    PointAdjustmentsService,
  ],
})
export class PeriodsApiModule {}
