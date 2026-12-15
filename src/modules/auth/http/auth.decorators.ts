import {
  createParamDecorator,
  SetMetadata,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AccessTokenClaims } from '../application/ports.js';

/** Identidad del usuario autenticado en la petición actual. */
export type AuthContext = AccessTokenClaims;

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export const IS_PUBLIC = 'auth:isPublic';

/**
 * Marca una ruta (o un controlador entero) como accesible sin sesión. Todo lo demás exige un
 * access token: si alguien olvida proteger una ruta nueva, queda cerrada, no abierta.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Inyecta la identidad del usuario: `me(@CurrentUser() auth: AuthContext)`. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthContext => {
    const { auth } = ctx.switchToHttp().getRequest<FastifyRequest>();
    // Solo pasa si se usa en una ruta marcada @Public().
    if (!auth) throw new UnauthorizedException('Inicia sesión para continuar');
    return auth;
  },
);
