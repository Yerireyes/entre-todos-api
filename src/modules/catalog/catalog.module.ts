import { Module } from '@nestjs/common';
import { CatalogService } from './application/catalog.service.js';
import { CatalogAccessReader, CatalogRepository } from './application/ports.js';
import { CatalogController } from './http/catalog.controller.js';
import { FamilyCatalogController } from './http/family-catalog.controller.js';
import { DrizzleCatalogAccessReader } from './infrastructure/drizzle-catalog-access.reader.js';
import { DrizzleCatalogRepository } from './infrastructure/drizzle-catalog.repository.js';

/** El catálogo base (público) y el catálogo de tareas de cada familia. */
@Module({
  controllers: [CatalogController, FamilyCatalogController],
  providers: [
    { provide: CatalogAccessReader, useClass: DrizzleCatalogAccessReader },
    { provide: CatalogRepository, useClass: DrizzleCatalogRepository },
    CatalogService,
  ],
})
export class CatalogModule {}
