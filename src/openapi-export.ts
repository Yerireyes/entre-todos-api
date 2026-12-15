/**
 * Exporta la especificación OpenAPI a openapi.json sin levantar el servidor.
 *
 *   pnpm openapi:export   → escribe openapi.json
 *   pnpm openapi:check    → falla si openapi.json no está al día (lo usa la CI)
 *
 * `preview: true` arma el grafo de módulos sin instanciar proveedores: no se conecta a
 * Postgres ni a Redis y no necesita variables de entorno. El frontend genera sus tipos a
 * partir del archivo.
 *
 * La comprobación compara el contenido, no el texto: release-please reescribe el JSON al
 * subir `info.version` y puede cambiar el formato sin cambiar el contrato.
 */
import 'reflect-metadata';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureHttp } from './infrastructure/http/configure-http.js';
import { buildOpenApiDocument } from './infrastructure/http/openapi.js';

const FILE = 'openapi.json';
const check = process.argv.includes('--check');

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
  preview: true,
  logger: false,
});
await configureHttp(app);
// Ida y vuelta por JSON: deja el documento tal como quedaría escrito (sin `undefined`).
const document = JSON.parse(JSON.stringify(buildOpenApiDocument(app))) as Record<string, unknown>;
await app.close();

if (check) {
  const committed: unknown = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
  if (!isDeepStrictEqual(committed, document)) {
    console.error(`✘ ${FILE} no está al día: ejecuta pnpm openapi:export y commitea el archivo.`);
    process.exit(1);
  }
  console.log(`✔ ${FILE} al día`);
} else {
  writeFileSync(FILE, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`✔ ${FILE} (${Object.keys(document.paths as object).length} rutas)`);
}
