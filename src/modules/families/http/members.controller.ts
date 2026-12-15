import { Body, Controller, Param, Patch, Post, UseFilters } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  createMemberSchema,
  familyMemberSchema,
  idSchema,
  memberInviteSchema,
  updateMemberSchema,
  type CreateMemberBody,
  type FamilyMember,
  type MemberInvite,
  type UpdateMemberBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, type AuthContext } from '../../auth/http/auth.decorators.js';
import { FamiliesService } from '../application/families.service.js';
import { InvitesService } from '../application/invites.service.js';
import { FamiliesErrorsFilter } from './families-errors.filter.js';

/** Miembros de una familia. Gestionarlos es cosa de sus admins. */
@ApiTags('families')
@ApiBearerAuth()
@ApiErrorResponse(401, 'Falta el access token o venció')
@ApiErrorResponse(403, '`not_family_admin`: solo un admin de la familia puede hacerlo')
@Controller('families/:familyId/members')
@UseFilters(FamiliesErrorsFilter)
export class MembersController {
  constructor(
    private readonly families: FamiliesService,
    private readonly invites: InvitesService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Dar de alta un miembro sin cuenta',
    description:
      'Para quien no tiene cuenta, como un niño: podrá reclamar su perfil con una invitación. ' +
      'Si no se indica, la capacidad es 100 para un adulto y 40 para un niño, y el color se ' +
      'elige de la paleta entre los que no usa otro miembro.',
  })
  @ApiCreatedResponse({ standardSchema: familyMemberSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`family_not_found`: la familia no existe o no eres miembro')
  create(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Body({ schema: createMemberSchema }) body: CreateMemberBody,
  ): Promise<FamilyMember> {
    return this.families.addMember(auth.userId, familyId, body);
  }

  @Patch(':memberId')
  @ApiOperation({
    summary: 'Editar un miembro',
    description:
      'Solo cambia lo que se envía. `active: false` lo da de baja sin borrar su historial y ' +
      '`active: true` lo reactiva. La familia siempre conserva al menos un admin activo con ' +
      'cuenta, y un miembro sin cuenta no puede ser admin.',
  })
  @ApiOkResponse({ standardSchema: familyMemberSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o `member_not_found`',
  )
  @ApiErrorResponse(
    409,
    '`last_admin` (dejaría la familia sin admin) o `admin_requires_account` (sin cuenta no ' +
      'puede ser admin)',
  )
  update(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('memberId', { schema: idSchema }) memberId: string,
    @Body({ schema: updateMemberSchema }) body: UpdateMemberBody,
  ): Promise<FamilyMember> {
    return this.families.updateMember(auth.userId, familyId, memberId, body);
  }

  @Post(':memberId/invites')
  @ApiOperation({
    summary: 'Invitar a un miembro sin cuenta a reclamar su perfil',
    description:
      'Devuelve un token de un solo uso que caduca a los 7 días. Solo se entrega esta vez: ' +
      'la API guarda su hash. Una invitación nueva anula las anteriores de ese miembro. ' +
      'Conviene compartirlo como enlace con el token en el fragmento (`/invitacion#<token>`).',
  })
  @ApiCreatedResponse({ standardSchema: memberInviteSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(
    404,
    '`family_not_found` (la familia no existe o no eres miembro) o `member_not_found`',
  )
  @ApiErrorResponse(
    409,
    '`member_has_account` (ya tiene cuenta) o `member_inactive` (está dado de baja)',
  )
  invite(
    @CurrentUser() auth: AuthContext,
    @Param('familyId', { schema: idSchema }) familyId: string,
    @Param('memberId', { schema: idSchema }) memberId: string,
  ): Promise<MemberInvite> {
    return this.invites.create(auth.userId, familyId, memberId);
  }
}
