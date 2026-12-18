import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseFilters,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  authResponseSchema,
  authUserSchema,
  googleLoginBodySchema,
  loginBodySchema,
  registerBodySchema,
  type AuthResponse,
  type AuthUser,
  type GoogleLoginBody,
  type LoginBody,
  type RegisterBody,
} from '../../../contracts/index.js';
import {
  ApiErrorResponse,
  ApiValidationErrorResponse,
} from '../../../infrastructure/http/api-error-response.js';
import { InvalidSessionError } from '../application/auth.errors.js';
import { AuthService, type ClientInfo, type IssuedSession } from '../application/auth.service.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth.config.js';
import { AuthErrorsFilter } from './auth-errors.filter.js';
import { CurrentUser, Public, type AuthContext } from './auth.decorators.js';
import {
  clearRefreshCookie,
  readRefreshCookie,
  REFRESH_COOKIE,
  setRefreshCookie,
} from './refresh-cookie.js';

@ApiTags('auth')
@Controller('auth')
@UseFilters(AuthErrorsFilter)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Crear una cuenta con correo y contraseña' })
  @ApiCreatedResponse({ standardSchema: authResponseSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(409, 'Ya existe una cuenta con ese correo')
  @ApiErrorResponse(
    429,
    '`too_many_attempts`: demasiados registros desde esta IP; `Retry-After` dice los segundos a esperar',
  )
  async register(
    @Body({ schema: registerBodySchema }) body: RegisterBody,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    return this.respond(reply, await this.auth.register(body, clientInfo(request)));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(401, 'Correo o contraseña incorrectos')
  @ApiErrorResponse(
    429,
    '`too_many_attempts`: demasiados fallos seguidos; `Retry-After` dice los segundos a esperar',
  )
  async login(
    @Body({ schema: loginBodySchema }) body: LoginBody,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    return this.respond(reply, await this.auth.login(body, clientInfo(request)));
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Entrar con Google',
    description:
      'Recibe el ID token de Google Identity Services. Si no hay cuenta con ese correo, la crea ' +
      '(sin contraseña y con el correo verificado). Si ya existe una con contraseña, la enlaza ' +
      'con Google, **borra su contraseña** y cierra sus otras sesiones: desde entonces se entra ' +
      'con Google. Responde como el login.',
  })
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiValidationErrorResponse()
  @ApiErrorResponse(
    401,
    '`invalid_google_token`: el token no es válido o el correo no está verificado',
  )
  @ApiErrorResponse(
    429,
    '`too_many_attempts`: demasiados fallos desde esta IP; `Retry-After` dice los segundos a esperar',
  )
  @ApiErrorResponse(503, '`google_login_unavailable`: la API no tiene configurado Google')
  async google(
    @Body({ schema: googleLoginBodySchema }) body: GoogleLoginBody,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    return this.respond(reply, await this.auth.loginWithGoogle(body, clientInfo(request)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiOperation({
    summary: 'Renovar la sesión',
    description:
      'Usa el refresh token de la cookie, lo rota y devuelve un access token nuevo. ' +
      'Un 409 significa que otra pestaña renovó primero: basta con reintentar.',
  })
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiErrorResponse(401, 'Sesión vencida, cerrada o inválida')
  @ApiErrorResponse(409, 'La sesión se renovó en paralelo; reintentar')
  async refresh(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const token = readRefreshCookie(request);
    if (!token) throw new InvalidSessionError();
    return this.respond(reply, await this.auth.refresh(token, clientInfo(request)));
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiOperation({ summary: 'Cerrar la sesión actual' })
  @ApiNoContentResponse()
  async logout(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    const token = readRefreshCookie(request);
    if (token) await this.auth.logout(token);
    clearRefreshCookie(reply, this.config.secureCookies);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Usuario de la sesión actual' })
  @ApiOkResponse({ standardSchema: authUserSchema })
  @ApiErrorResponse(401, 'Falta el access token o venció')
  me(@CurrentUser() auth: AuthContext): Promise<AuthUser> {
    return this.auth.me(auth.userId);
  }

  private respond(reply: FastifyReply, session: IssuedSession): AuthResponse {
    setRefreshCookie(
      reply,
      session.refreshToken,
      session.refreshExpiresAt,
      this.config.secureCookies,
    );
    return {
      accessToken: session.accessToken,
      tokenType: 'Bearer',
      expiresIn: session.expiresIn,
      user: session.user,
    };
  }
}

function clientInfo(request: FastifyRequest): ClientInfo {
  return { userAgent: request.headers['user-agent'] ?? null, ip: request.ip ?? null };
}
