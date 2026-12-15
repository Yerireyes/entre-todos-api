import { Body, Controller, Get, Param, Post, UseFilters } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createFamilySchema,
  familySchema,
  idSchema,
  myFamiliesResponseSchema,
  type CreateFamilyBody,
  type Family,
  type FamilySummary,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { FamiliesService } from '../application/families.service.js';
import { FamiliesErrorsFilter } from './families-errors.filter.js';

@ApiTags('families')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families')
@UseFilters(FamiliesErrorsFilter)
export class FamiliesController {
  constructor(private readonly families: FamiliesService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear una familia',
    description:
      'Crea la familia con el catálogo base de tareas y penitencias. Quien la crea queda como ' +
      'su primer miembro, con rol admin y el nombre de su cuenta. Un usuario puede pertenecer ' +
      'a varias familias.',
  })
  @ApiCreatedResponse({ standardSchema: familySchema })
  @ApiValidationErrorResponse()
  create(
    @CurrentUser() auth: AuthContext,
    @Body({ schema: createFamilySchema }) body: CreateFamilyBody,
  ): Promise<Family> {
    return this.families.create(auth.userId, body);
  }

  @Get('mine')
  @ApiOperation({
    summary: 'Mis familias',
    description: 'Familias en las que el usuario es miembro activo. Vacía si aún no tiene ninguna.',
  })
  @ApiOkResponse({ standardSchema: myFamiliesResponseSchema })
  listMine(@CurrentUser() auth: AuthContext): Promise<FamilySummary[]> {
    return this.families.listMine(auth.userId);
  }

  @Get(':familyId')
  @ApiOperation({ summary: 'Una familia con sus miembros' })
  @ApiOkResponse({ standardSchema: familySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, 'La familia no existe o no eres miembro')
  get(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<Family> {
    return this.families.get(auth.userId, familyId);
  }
}
