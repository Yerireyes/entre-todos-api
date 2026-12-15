import { Module } from '@nestjs/common';
import { CatalogController } from './http/catalog.controller.js';

@Module({
  controllers: [CatalogController],
})
export class CatalogModule {}
