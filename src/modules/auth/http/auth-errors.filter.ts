import {
  Catch,
  HttpStatus,
  Inject,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { ApiError } from '../../../contracts/index.js';
import {
  AuthError,
  ConcurrentRefreshError,
  EmailTakenError,
  InvalidCredentialsError,
  InvalidSessionError,
} from '../application/auth.errors.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth.config.js';
import { clearRefreshCookie } from './refresh-cookie.js';

/** Traduce los errores de negocio de autenticación a respuestas HTTP. */
@Catch(AuthError)
export class AuthErrorsFilter implements ExceptionFilter {
  private readonly secureCookies: boolean;

  constructor(@Inject(AUTH_CONFIG) config: AuthConfig) {
    this.secureCookies = config.secureCookies;
  }

  catch(error: AuthError, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const statusCode = statusFor(error);
    // Una sesión inválida no se recupera: se borra la cookie para que el cliente no insista.
    if (error instanceof InvalidSessionError) clearRefreshCookie(reply, this.secureCookies);
    const body: ApiError = { statusCode, message: error.message };
    void reply.status(statusCode).send(body);
  }
}

function statusFor(error: AuthError): number {
  if (error instanceof EmailTakenError) return HttpStatus.CONFLICT;
  if (error instanceof ConcurrentRefreshError) return HttpStatus.CONFLICT;
  if (error instanceof InvalidCredentialsError) return HttpStatus.UNAUTHORIZED;
  if (error instanceof InvalidSessionError) return HttpStatus.UNAUTHORIZED;
  return HttpStatus.BAD_REQUEST;
}
