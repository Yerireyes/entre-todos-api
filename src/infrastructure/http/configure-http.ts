import fastifyCookie from '@fastify/cookie';
import { VersioningType } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * Configuración HTTP común al servidor, a los tests e2e y al exportador de OpenAPI, para que
 * todos vean exactamente las mismas rutas: /api/v1/...
 * Con versionado por URI se puede publicar una v2 sin romper clientes móviles antiguos.
 */
export async function configureHttp(app: NestFastifyApplication): Promise<void> {
  // Lectura y escritura de cookies (el refresh token viaja en una).
  await app.register(fastifyCookie);
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
}
