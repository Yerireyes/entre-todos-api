import { Module } from '@nestjs/common';
import { Clock, SystemClock } from '../../infrastructure/time/clock.js';
import { FamiliesService } from './application/families.service.js';
import { InvitesService } from './application/invites.service.js';
import { AccountsReader, FamiliesRepository, InvitesRepository } from './application/ports.js';
import { FamiliesErrorsFilter } from './http/families-errors.filter.js';
import { FamiliesController } from './http/families.controller.js';
import { InvitesController } from './http/invites.controller.js';
import { MembersController } from './http/members.controller.js';
import { DrizzleAccountsReader } from './infrastructure/drizzle-accounts.reader.js';
import { DrizzleFamiliesRepository } from './infrastructure/drizzle-families.repository.js';
import { DrizzleInvitesRepository } from './infrastructure/drizzle-invites.repository.js';

/** Familias, sus miembros y las invitaciones para reclamar un miembro con una cuenta. */
@Module({
  controllers: [FamiliesController, MembersController, InvitesController],
  providers: [
    { provide: FamiliesRepository, useClass: DrizzleFamiliesRepository },
    { provide: AccountsReader, useClass: DrizzleAccountsReader },
    { provide: InvitesRepository, useClass: DrizzleInvitesRepository },
    { provide: Clock, useClass: SystemClock },
    FamiliesService,
    InvitesService,
    FamiliesErrorsFilter,
  ],
})
export class FamiliesModule {}
