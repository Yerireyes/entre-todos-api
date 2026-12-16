import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { from, lastValueFrom, type Observable } from 'rxjs';
import type { Database } from './client.js';
import { DATABASE } from './database.module.js';
import { runWithUserContext } from './request-context.js';

/**
 * Corre cada petición autenticada dentro de una transacción con `app.user_id` (ADR 0006). Se
 * registra en la API después del guard global, que es quien deja `request.auth`. Las rutas
 * públicas siguen sin contexto: no ven datos de ninguna familia.
 *
 * Si el controlador falla, la transacción se deshace entera.
 */
@Injectable()
export class DatabaseContextInterceptor implements NestInterceptor {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const userId = context.switchToHttp().getRequest<FastifyRequest>().auth?.userId;
    if (!userId) return next.handle();
    return from(
      runWithUserContext(this.db, userId, () =>
        lastValueFrom(next.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
