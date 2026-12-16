import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createPointAdjustmentSchema,
  idSchema,
  listPointAdjustmentsQuerySchema,
  pointAdjustmentPageSchema,
  pointAdjustmentSchema,
  type CreatePointAdjustmentBody,
  type ListPointAdjustmentsQuery,
  type PointAdjustment,
  type PointAdjustmentPage,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { PointAdjustmentsService } from '../application/point-adjustments.service.js';

/** Bonos y descuentos de puntos que aplica un admin, con su motivo. */
@ApiTags('point-adjustments')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId/point-adjustments')
export class PointAdjustmentsController {
  constructor(private readonly adjustments: PointAdjustmentsService) {}

  @Post()
  @ApiOperation({
    summary: 'Ajustar los puntos de un miembro',
    description:
      'Un admin suma (bono) o resta (descuento) puntos a otro miembro activo, con un motivo. ' +
      'Cuenta en el periodo en curso, junto a sus registros aprobados. Nadie ajusta los suyos.',
  })
  @ApiCreatedResponse({ standardSchema: pointAdjustmentSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_adjust_points`: solo un admin, y no a sí mismo')
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o `member_not_found` (no es ' +
      'un miembro activo de la familia)',
  )
  create(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createPointAdjustmentSchema }) body: CreatePointAdjustmentBody,
  ): Promise<PointAdjustment> {
    return this.adjustments.create(auth.userId, familyId, body);
  }

  @Get()
  @ApiOperation({
    summary: 'Historial de ajustes de puntos',
    description:
      'Del más reciente al más antiguo, paginado por cursor (`nextCursor`). Lo ve cualquier ' +
      'miembro; `memberId` deja solo los de ese miembro.',
  })
  @ApiOkResponse({ standardSchema: pointAdjustmentPageSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Query({ schema: listPointAdjustmentsQuerySchema }) query: ListPointAdjustmentsQuery,
  ): Promise<PointAdjustmentPage> {
    return this.adjustments.list(auth.userId, familyId, query);
  }
}
