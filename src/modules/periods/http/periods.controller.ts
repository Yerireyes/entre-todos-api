import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { idSchema, periodProgressSchema, type PeriodProgress } from '../../../contracts/index.js';
import { ApiErrorResponse } from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { PeriodProgressService } from '../application/period-progress.service.js';

/** Periodos de una familia vistos desde la API. El cierre lo hace el worker. */
@ApiTags('periods')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId/periods')
export class PeriodsController {
  constructor(private readonly progress: PeriodProgressService) {}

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
