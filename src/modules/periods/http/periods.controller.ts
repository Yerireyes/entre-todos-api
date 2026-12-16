import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  closedPeriodPageSchema,
  idSchema,
  listClosedPeriodsQuerySchema,
  periodProgressSchema,
  type ClosedPeriodPage,
  type ListClosedPeriodsQuery,
  type PeriodProgress,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { ClosedPeriodsService } from '../application/closed-periods.service.js';
import { PeriodProgressService } from '../application/period-progress.service.js';

/** Periodos de una familia vistos desde la API. El cierre lo hace el worker. */
@ApiTags('periods')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId/periods')
export class PeriodsController {
  constructor(
    private readonly progress: PeriodProgressService,
    private readonly closed: ClosedPeriodsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Historial de periodos cerrados',
    description:
      'Del más reciente al más antiguo, paginado por cursor (`nextCursor`). Cada periodo trae ' +
      'la meta, los puntos y si cumplió cada miembro evaluado, con las penitencias que le ' +
      'asignó ese cierre. El periodo en curso no aparece: está en `periods/current`.',
  })
  @ApiOkResponse({ standardSchema: closedPeriodPageSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Query({ schema: listClosedPeriodsQuerySchema }) query: ListClosedPeriodsQuery,
  ): Promise<ClosedPeriodPage> {
    return this.closed.list(auth.userId, familyId, query);
  }

  @Get('current')
  @ApiOperation({
    summary: 'Progreso del periodo en curso',
    description:
      'Meta y puntos de cada miembro activo, calculados como al cerrar el periodo: solo cuentan ' +
      'los registros aprobados (y los ajustes); los pendientes se muestran aparte.',
  })
  @ApiOkResponse({ standardSchema: periodProgressSchema })
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  current(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<PeriodProgress> {
    return this.progress.current(auth.userId, familyId);
  }
}
