import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { ApiError } from '../../../contracts/index.js';
import {
  AccountNotFoundError,
  FamiliesError,
  FamilyNotFoundError,
} from '../application/families.errors.js';

/** Traduce los errores de negocio de familias a respuestas HTTP. */
@Catch(FamiliesError)
export class FamiliesErrorsFilter implements ExceptionFilter {
  catch(error: FamiliesError, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const statusCode = statusFor(error);
    const body: ApiError = { statusCode, message: error.message };
    void reply.status(statusCode).send(body);
  }
}

function statusFor(error: FamiliesError): number {
  if (error instanceof FamilyNotFoundError) return HttpStatus.NOT_FOUND;
  if (error instanceof AccountNotFoundError) return HttpStatus.UNAUTHORIZED;
  return HttpStatus.BAD_REQUEST;
}
