import type { FastifyReply, FastifyRequest } from 'fastify';

export const REFRESH_COOKIE = 'et_refresh';

/**
 * El refresh token viaja en una cookie que el navegador solo envía a las rutas de auth:
 * - `httpOnly`: JavaScript no la puede leer (un XSS no se lleva la sesión larga).
 * - `sameSite: strict`: otros sitios no pueden provocar su envío (CSRF).
 * - `path`: no acompaña al resto de peticiones de la API.
 */
const cookieOptions = (secure: boolean) =>
  ({ httpOnly: true, sameSite: 'strict', secure, path: '/api/v1/auth' }) as const;

export function setRefreshCookie(
  reply: FastifyReply,
  token: string,
  expires: Date,
  secure: boolean,
): void {
  reply.setCookie(REFRESH_COOKIE, token, { ...cookieOptions(secure), expires });
}

export function clearRefreshCookie(reply: FastifyReply, secure: boolean): void {
  reply.clearCookie(REFRESH_COOKIE, cookieOptions(secure));
}

export function readRefreshCookie(request: FastifyRequest): string | null {
  return request.cookies[REFRESH_COOKIE] || null;
}
