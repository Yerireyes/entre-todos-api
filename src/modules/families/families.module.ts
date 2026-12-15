import { Module } from '@nestjs/common';
import { FamiliesService } from './application/families.service.js';
import { AccountsReader, FamiliesRepository } from './application/ports.js';
import { FamiliesErrorsFilter } from './http/families-errors.filter.js';
import { FamiliesController } from './http/families.controller.js';
import { DrizzleAccountsReader } from './infrastructure/drizzle-accounts.reader.js';
import { DrizzleFamiliesRepository } from './infrastructure/drizzle-families.repository.js';

/** Familias y su primer miembro. Las altas de más miembros e invitaciones vendrán después. */
@Module({
  controllers: [FamiliesController],
  providers: [
    { provide: FamiliesRepository, useClass: DrizzleFamiliesRepository },
    { provide: AccountsReader, useClass: DrizzleAccountsReader },
    FamiliesService,
    FamiliesErrorsFilter,
  ],
})
export class FamiliesModule {}
