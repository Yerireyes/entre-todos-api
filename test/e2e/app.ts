import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { loadDotEnv } from '../../src/config/load-env.js';
import { configureHttp } from '../../src/infrastructure/http/configure-http.js';

/** Levanta la app completa, igual que main.ts pero sin abrir un puerto (se usa `inject`). */
export async function createTestApp(): Promise<NestFastifyApplication> {
  // Antes de leer .env: loadEnvFile no pisa variables ya definidas.
  process.env.LOG_LEVEL ??= 'warn';
  loadDotEnv();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), {
    logger: false,
  });
  await configureHttp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

/** Correo único por ejecución, para no chocar con datos de corridas anteriores. */
export const uniqueEmail = (name: string) =>
  `${name}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@e2e.test`;
