/**
 * Exporta la especificación OpenAPI a openapi.json sin levantar el servidor.
 *
 *   pnpm openapi:export
 *
 * `preview: true` arma el grafo de módulos sin instanciar proveedores: no se conecta a
 * Postgres ni a Redis y no necesita variables de entorno. La CI comprueba que el archivo
 * esté al día; el frontend genera sus tipos a partir de él.
 */
import 'reflect-metadata';
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureHttp } from './infrastructure/http/configure-http.js';
import { buildOpenApiDocument } from './infrastructure/http/openapi.js';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
  preview: true,
  logger: false,
});
await configureHttp(app);
const document = buildOpenApiDocument(app);
writeFileSync('openapi.json', `${JSON.stringify(document, null, 2)}\n`);
console.log(`✔ openapi.json (${Object.keys(document.paths).length} rutas)`);
await app.close();
