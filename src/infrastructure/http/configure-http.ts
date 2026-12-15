import { VersioningType, type INestApplication } from '@nestjs/common';

/**
 * Configuración HTTP común al servidor y al exportador de OpenAPI, para que ambos generen
 * exactamente las mismas rutas: /api/v1/...
 * Con versionado por URI se puede publicar una v2 sin romper clientes móviles antiguos.
 */
export function configureHttp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
}
