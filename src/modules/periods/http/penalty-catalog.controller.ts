import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createPenaltyRuleSchema,
  createPenaltySchema,
  idSchema,
  penaltyListSchema,
  penaltyRuleListSchema,
  penaltyRuleSchema,
  penaltySchema,
  updatePenaltyRuleSchema,
  updatePenaltySchema,
  type CreatePenaltyBody,
  type CreatePenaltyRuleBody,
  type Penalty,
  type PenaltyList,
  type PenaltyRule,
  type PenaltyRuleList,
  type UpdatePenaltyBody,
  type UpdatePenaltyRuleBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { PenaltyCatalogService } from '../application/penalty-catalog.service.js';

const NOT_ADMIN = '`not_family_admin`: solo un admin de la familia puede hacerlo';
const NEXT_CLOSE = 'El cambio cuenta desde el próximo cierre de periodo.';

/**
 * Catálogo de penitencias de la familia y reglas que las asignan al cerrar un periodo. No se
 * borran (las asignadas las siguen mostrando): se desactivan.
 */
@ApiTags('penalties')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families/:familyId')
export class PenaltyCatalogController {
  constructor(private readonly catalog: PenaltyCatalogService) {}

  @Get('penalties')
  @ApiOperation({
    summary: 'Catálogo de penitencias',
    description:
      'Activas e inactivas, para cualquier miembro. Primero las del catálogo base (por nombre) ' +
      'y luego las propias, de la más antigua a la más nueva.',
  })
  @ApiOkResponse({ standardSchema: penaltyListSchema })
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  listPenalties(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<PenaltyList> {
    return this.catalog.listPenalties(auth.userId, familyId);
  }

  @Post('penalties')
  @ApiOperation({
    summary: 'Crear una penitencia',
    description:
      'Solo para admins. El nombre no se repite en la familia (sin distinguir mayúsculas). ' +
      NEXT_CLOSE,
  })
  @ApiCreatedResponse({ standardSchema: penaltySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, NOT_ADMIN)
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  @ApiErrorResponse(409, '`penalty_name_taken`: ya hay una penitencia con ese nombre')
  createPenalty(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createPenaltySchema }) body: CreatePenaltyBody,
  ): Promise<Penalty> {
    return this.catalog.createPenalty(auth.userId, familyId, body);
  }

  @Patch('penalties/:penaltyId')
  @ApiOperation({
    summary: 'Editar una penitencia',
    description:
      'Solo para admins. Solo cambia lo que se envía. `active: false` la retira: el cierre ya ' +
      'no la elige, y una regla que la tenga fija elige otra al azar. Las ya asignadas no ' +
      `cambian. ${NEXT_CLOSE}`,
  })
  @ApiOkResponse({ standardSchema: penaltySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, NOT_ADMIN)
  @ApiErrorResponse(404, '`family_not_found` (no eres miembro) o `penalty_not_found`')
  @ApiErrorResponse(409, '`penalty_name_taken`: ya hay otra penitencia con ese nombre')
  updatePenalty(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('penaltyId', { schema: idSchema }) penaltyId: string,
    @Body({ schema: updatePenaltySchema }) body: UpdatePenaltyBody,
  ): Promise<Penalty> {
    return this.catalog.updatePenalty(auth.userId, familyId, penaltyId, body);
  }

  @Get('penalty-rules')
  @ApiOperation({
    summary: 'Reglas de penitencia',
    description:
      'Activas e inactivas, para cualquier miembro. `penalty.active: false` indica que la ' +
      'penitencia fija está retirada: el cierre elegirá una al azar.',
  })
  @ApiOkResponse({ standardSchema: penaltyRuleListSchema })
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  listRules(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<PenaltyRuleList> {
    return this.catalog.listRules(auth.userId, familyId);
  }

  @Post('penalty-rules')
  @ApiOperation({ summary: 'Crear una regla', description: `Solo para admins. ${NEXT_CLOSE}` })
  @ApiCreatedResponse({ standardSchema: penaltyRuleSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, NOT_ADMIN)
  @ApiErrorResponse(404, '`family_not_found` (no eres miembro) o `penalty_not_found`')
  createRule(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createPenaltyRuleSchema }) body: CreatePenaltyRuleBody,
  ): Promise<PenaltyRule> {
    return this.catalog.createRule(auth.userId, familyId, body);
  }

  @Patch('penalty-rules/:ruleId')
  @ApiOperation({
    summary: 'Editar una regla',
    description:
      'Solo para admins. Solo cambia lo que se envía, también `active`. Al pasar a ' +
      '`consecutive` la ventana se quita sola; al pasar a `window` hay que enviarla. ' +
      NEXT_CLOSE,
  })
  @ApiOkResponse({ standardSchema: penaltyRuleSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, NOT_ADMIN)
  @ApiErrorResponse(
    404,
    '`family_not_found` (no eres miembro), `penalty_rule_not_found` o `penalty_not_found`',
  )
  @ApiErrorResponse(
    422,
    '`invalid_penalty_rule`: con el cambio, la regla queda en una combinación imposible',
  )
  updateRule(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('ruleId', { schema: idSchema }) ruleId: string,
    @Body({ schema: updatePenaltyRuleSchema }) body: UpdatePenaltyRuleBody,
  ): Promise<PenaltyRule> {
    return this.catalog.updateRule(auth.userId, familyId, ruleId, body);
  }
}
