import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { BusinessError } from '../../application/errors.js';
import type { ApiError, ApiErrorCode } from '../../contracts/index.js';

/** Estado HTTP de cada código. Es exhaustivo: un código nuevo no compila hasta tener el suyo. */
const STATUS_BY_CODE: Record<ApiErrorCode, HttpStatus> = {
  family_not_found: HttpStatus.NOT_FOUND,
  member_not_found: HttpStatus.NOT_FOUND,
  not_family_admin: HttpStatus.FORBIDDEN,
  admin_requires_account: HttpStatus.CONFLICT,
  last_admin: HttpStatus.CONFLICT,
  account_not_found: HttpStatus.UNAUTHORIZED,
  member_has_account: HttpStatus.CONFLICT,
  member_inactive: HttpStatus.CONFLICT,
  invite_not_found: HttpStatus.NOT_FOUND,
  invite_expired: HttpStatus.GONE,
  invite_already_used: HttpStatus.CONFLICT,
  already_member: HttpStatus.CONFLICT,
  cannot_manage_catalog: HttpStatus.FORBIDDEN,
  task_not_found: HttpStatus.NOT_FOUND,
  category_not_found: HttpStatus.UNPROCESSABLE_ENTITY,
  task_name_taken: HttpStatus.CONFLICT,
};

/** Traduce los errores de negocio de todos los módulos a respuestas HTTP con su `code`. */
@Catch(BusinessError)
export class BusinessErrorsFilter implements ExceptionFilter {
  catch(error: BusinessError, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const statusCode = STATUS_BY_CODE[error.code];
    const body: ApiError = { statusCode, code: error.code, message: error.message };
    void reply.status(statusCode).send(body);
  }
}
