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
  period_change_in_progress: HttpStatus.CONFLICT,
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
  category_name_taken: HttpStatus.CONFLICT,
  category_has_tasks: HttpStatus.CONFLICT,
  category_order_outdated: HttpStatus.CONFLICT,
  cannot_log_for_member: HttpStatus.FORBIDDEN,
  task_inactive: HttpStatus.CONFLICT,
  log_outside_period: HttpStatus.UNPROCESSABLE_ENTITY,
  task_log_not_found: HttpStatus.NOT_FOUND,
  cannot_review_task_log: HttpStatus.FORBIDDEN,
  task_log_already_reviewed: HttpStatus.CONFLICT,
  penalty_assignment_not_found: HttpStatus.NOT_FOUND,
  cannot_resolve_penalty: HttpStatus.FORBIDDEN,
  penalty_already_resolved: HttpStatus.CONFLICT,
  penalty_not_found: HttpStatus.NOT_FOUND,
  penalty_name_taken: HttpStatus.CONFLICT,
  penalty_rule_not_found: HttpStatus.NOT_FOUND,
  invalid_penalty_rule: HttpStatus.UNPROCESSABLE_ENTITY,
  cannot_adjust_points: HttpStatus.FORBIDDEN,
  too_many_attempts: HttpStatus.TOO_MANY_REQUESTS,
  invalid_google_token: HttpStatus.UNAUTHORIZED,
  google_login_unavailable: HttpStatus.SERVICE_UNAVAILABLE,
};

/** Traduce los errores de negocio de todos los módulos a respuestas HTTP con su `code`. */
@Catch(BusinessError)
export class BusinessErrorsFilter implements ExceptionFilter {
  catch(error: BusinessError, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    const statusCode = STATUS_BY_CODE[error.code];
    if (error.retryAfterSeconds !== undefined) {
      void reply.header('Retry-After', String(error.retryAfterSeconds));
    }
    const body: ApiError = { statusCode, code: error.code, message: error.message };
    void reply.status(statusCode).send(body);
  }
}
