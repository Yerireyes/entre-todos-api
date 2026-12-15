import { Body, Controller, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  familySchema,
  invitePreviewSchema,
  inviteTokenBodySchema,
  type Family,
  type InvitePreview,
  type InviteTokenBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { CurrentUser, Public, type AuthContext } from '../../auth/http/auth.decorators.js';
import { InvitesService } from '../application/invites.service.js';
import { FamiliesErrorsFilter } from './families-errors.filter.js';

/**
 * Lado de quien recibe una invitación. El token va en el cuerpo, no en la URL, para que no
 * quede en logs ni en el historial del navegador.
 */
@ApiTags('invites')
@Controller('invites')
@UseFilters(FamiliesErrorsFilter)
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Public()
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ver una invitación antes de aceptarla',
    description: 'No requiere sesión: se muestra antes de registrarse o iniciar sesión.',
  })
  @ApiOkResponse({ standardSchema: invitePreviewSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(404, '`invite_not_found`: no existe, se reemplazó o el miembro se dio de baja')
  @ApiErrorResponse(409, '`invite_already_used`: el perfil ya tiene una cuenta enlazada')
  @ApiErrorResponse(410, '`invite_expired`: caducó; hay que pedir otra')
  preview(@Body({ schema: inviteTokenBodySchema }) body: InviteTokenBody): Promise<InvitePreview> {
    return this.invites.preview(body.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Aceptar una invitación',
    description:
      'Enlaza la cuenta de la sesión al miembro invitado, que conserva todo su historial, y ' +
      'devuelve la familia a la que se acaba de unir.',
  })
  @ApiOkResponse({ standardSchema: familySchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(401, 'Falta el access token o venció')
  @ApiErrorResponse(404, '`invite_not_found`: no existe, se reemplazó o el miembro se dio de baja')
  @ApiErrorResponse(
    409,
    '`invite_already_used` (ya se usó) o `already_member` (ya tienes un perfil en esa familia)',
  )
  @ApiErrorResponse(410, '`invite_expired`: caducó; hay que pedir otra')
  accept(
    @CurrentUser() auth: AuthContext,
    @Body({ schema: inviteTokenBodySchema }) body: InviteTokenBody,
  ): Promise<Family> {
    return this.invites.accept(auth.userId, body.token);
  }
}
