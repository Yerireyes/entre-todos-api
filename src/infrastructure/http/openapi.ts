import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/**
 * Especificación OpenAPI de la API. Los esquemas salen directamente de src/contracts: los
 * controladores pasan el esquema Zod con `standardSchema`, sin duplicar DTOs.
 *
 * Es el contrato con los clientes: `pnpm openapi:export` la guarda en openapi.json y el
 * frontend genera sus tipos a partir de ella.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Entre Todos API')
    .setDescription(
      'Reparto justo de las tareas del hogar: familias, tareas, puntos y penitencias.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth('et_refresh')
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Documentación interactiva en /api/docs y especificación en /api/docs-json. */
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app), {
    jsonDocumentUrl: 'api/docs-json',
  });
}
