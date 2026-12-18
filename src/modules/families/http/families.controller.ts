import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createFamilySchema,
  familySchema,
  idSchema,
  myFamiliesResponseSchema,
  updateFamilySchema,
  type CreateFamilyBody,
  type Family,
  type FamilySummary,
  type UpdateFamilyBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { FamiliesService } from '../application/families.service.js';

@ApiTags('families')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@Controller('families')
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

  @Patch(':familyId')
  @ApiOperation({
    summary: 'Editar una familia',
    description:
      'Solo para admins. Solo cambia lo que se envía. El nombre y `settings` cambian al ' +
      'momento (cada clave de `settings` por separado). La meta, la zona horaria, el día de ' +
      'inicio y el tipo de periodo (semanal o quincenal) valen desde el próximo periodo: el ' +
      'periodo en curso termina con las reglas con las que empezó. Quedan en `pendingChange`, ' +
      'con la fecha en que entran en vigor. Si cambia la zona o el día de inicio, el primer ' +
      'periodo nuevo puede ser más corto, con la meta reducida en proporción. Enviar el valor ' +
      'vigente quita ese campo del cambio programado.',
  })
  @ApiOkResponse({ standardSchema: familySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`not_family_admin`: solo un admin de la familia puede hacerlo')
  @ApiErrorResponse(404, 'La familia no existe o no eres miembro')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: updateFamilySchema }) body: UpdateFamilyBody,
  ): Promise<Family> {
    return this.families.update(auth.userId, familyId, body);
  }

  @Delete(':familyId/pending-change')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Anular el cambio programado',
    description:
      'Solo para admins. Quita `pendingChange`: la meta y los periodos siguen como están. Si ' +
      'no hay nada programado, no hace nada.',
  })
  @ApiNoContentResponse()
  @ApiValidationErrorResponse()
  @ApiErrorResponse(403, '`not_family_admin`: solo un admin de la familia puede hacerlo')
  @ApiErrorResponse(404, 'La familia no existe o no eres miembro')
  cancelPendingChange(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
  ): Promise<void> {
    return this.families.cancelPendingChange(auth.userId, familyId);
  }
}
