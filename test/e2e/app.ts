import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { ENV, type Env } from '../../src/config/env.js';
import { loadDotEnv } from '../../src/config/load-env.js';
import type { AttemptWindow } from '../../src/domain/index.js';
import {
  createDb,
  type Database,
  type DbConnection,
} from '../../src/infrastructure/database/client.js';
import { configureHttp } from '../../src/infrastructure/http/configure-http.js';
import { configureCors } from '../../src/infrastructure/http/cors.js';
import { AttemptCounter, GoogleIdTokenVerifier } from '../../src/modules/auth/application/ports.js';

/** Contador que nunca llega al límite. */
class UnlimitedAttempts extends AttemptCounter {
  async peek(): Promise<AttemptWindow> {
    return { count: 0, resetInMs: 0 };
  }
  async hit(): Promise<AttemptWindow> {
    return { count: 0, resetInMs: 0 };
  }
  async reset(): Promise<void> {}
}

export interface TestAppOptions {
  /**
   * Aplicar los límites de intentos reales (Redis). Por defecto no: todas las peticiones de
   * `inject` salen de 127.0.0.1 y los registros de los distintos tests chocarían entre sí. Solo
   * los activa el test que los prueba, con una IP distinta en cada caso.
   */
  attemptLimits?: boolean;
  /** Sustituye la comprobación de los ID tokens de Google (los tests no hablan con Google). */
  google?: GoogleIdTokenVerifier;
}

/** Levanta la app completa, igual que main.ts pero sin abrir un puerto (se usa `inject`). */
export async function createTestApp(options: TestAppOptions = {}): Promise<NestFastifyApplication> {
  // Antes de leer .env: loadEnvFile no pisa variables ya definidas.
  process.env.LOG_LEVEL ??= 'warn';
  loadDotEnv();
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (!options.attemptLimits) {
    builder.overrideProvider(AttemptCounter).useValue(new UnlimitedAttempts());
  }
  if (options.google) builder.overrideProvider(GoogleIdTokenVerifier).useValue(options.google);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), {
    logger: false,
  });
  await configureHttp(app);
  configureCors(app, app.get<Env>(ENV).WEB_ORIGIN);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

let owner: DbConnection | undefined;

/**
 * Conexión como dueño de las tablas, sin Row-Level Security, para preparar y comprobar datos
 * directamente en la base de datos (como hace el worker). Lo que se prueba por HTTP sigue
 * pasando por el rol de la API y sus políticas. `setup.ts` la cierra al acabar cada archivo.
 */
export function ownerDb(): Database {
  loadDotEnv();
  owner ??= createDb(process.env.DATABASE_URL!, { max: 4 });
  return owner.db;
}

export async function closeOwnerDb(): Promise<void> {
  await owner?.close();
  owner = undefined;
}

/** Correo único por ejecución, para no chocar con datos de corridas anteriores. */
export const uniqueEmail = (name: string) =>
  `${name}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@e2e.test`;
