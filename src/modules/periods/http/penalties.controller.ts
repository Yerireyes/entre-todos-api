import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  idSchema,
  listPenaltyAssignmentsQuerySchema,
  penaltyAssignmentPageSchema,
  penaltyAssignmentSchema,
  resolvePenaltySchema,
  type ListPenaltyAssignmentsQuery,
  type PenaltyAssignment,
  type PenaltyAssignmentPage,
  type ResolvePenaltyBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { PenaltiesService } from '../application/penalties.service.js';

/** Penitencias que el cierre de cada periodo asignó a quien no llegó a su meta. */
@ApiTags('penalties')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId/penalty-assignments')
export class PenaltiesController {
  constructor(private readonly penalties: PenaltiesService) {}

  @Get()
  @ApiOperation({
    summary: 'Penitencias asignadas',
    description:
      'De la más reciente a la más antigua, paginadas por cursor (`nextCursor`). Las ve toda ' +
      'la familia. `status=pending` da las que faltan por cumplir.',
  })
  @ApiOkResponse({ standardSchema: penaltyAssignmentPageSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Query({ schema: listPenaltyAssignmentsQuerySchema }) query: ListPenaltyAssignmentsQuery,
  ): Promise<PenaltyAssignmentPage> {
    return this.penalties.list(auth.userId, familyId, query);
  }

  @Post(':assignmentId/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dar por cumplida o perdonar una penitencia',
    description:
      'Un adulto o admin la da por cumplida (`done`); solo un admin la perdona (`forgiven`). ' +
      'Nadie resuelve las suyas, y cada penitencia se resuelve una sola vez.',
  })
  @ApiOkResponse({ standardSchema: penaltyAssignmentSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`cannot_resolve_penalty`: no puedes resolver esta penitencia')
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o ' +
      '`penalty_assignment_not_found`',
  )
  @ApiErrorResponse(409, '`penalty_already_resolved`: ya se cumplió o se perdonó')
  resolve(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('assignmentId', { schema: idSchema }) assignmentId: string,
    @Body({ schema: resolvePenaltySchema }) body: ResolvePenaltyBody,
  ): Promise<PenaltyAssignment> {
    return this.penalties.resolve(auth.userId, familyId, assignmentId, body);
  }
}
