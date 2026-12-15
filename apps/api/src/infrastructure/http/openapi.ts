import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Documentación interactiva en /api/docs y especificación OpenAPI en /api/docs-json.
 * Los esquemas de respuesta salen directamente de @entre-todos/contracts: los controladores
 * pasan el esquema Zod con `standardSchema`, sin duplicar DTOs.
 */
export function setupOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Entre Todos API')
    .setDescription(
      'Reparto justo de las tareas del hogar: familias, tareas, puntos y penitencias.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
}
