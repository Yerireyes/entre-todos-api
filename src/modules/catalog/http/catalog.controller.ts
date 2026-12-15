import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  defaultCatalogResponseSchema,
  type DefaultCatalogResponse,
} from '../../../contracts/index.js';
import { DEFAULT_CATEGORIES, DEFAULT_PENALTIES, DEFAULT_TASKS } from '../../../domain/index.js';
import { Public } from '../../auth/http/auth.decorators.js';

@Public()
@ApiTags('catalog')
@Controller('catalog')
export class CatalogController {
  /** Catálogo con el que empieza cada familia nueva. Público: se muestra antes de registrarse. */
  @Get('default')
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiOperation({ summary: 'Catálogo base de tareas y penitencias' })
  @ApiOkResponse({ standardSchema: defaultCatalogResponseSchema })
  getDefault(): DefaultCatalogResponse {
    return {
      categories: DEFAULT_CATEGORIES.map((category) => ({
        ...category,
        tasks: DEFAULT_TASKS.filter((task) => task.categoryKey === category.key).map(
          ({ name, points, estimatedMinutes }) => ({ name, points, estimatedMinutes }),
        ),
      })),
      penalties: DEFAULT_PENALTIES.map(({ name, description }) => ({ name, description })),
    };
  }
}
