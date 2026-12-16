import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { loadDotEnv } from '../../src/config/load-env.js';
import type { AttemptWindow } from '../../src/domain/index.js';
import { configureHttp } from '../../src/infrastructure/http/configure-http.js';
import { AttemptCounter } from '../../src/modules/auth/application/ports.js';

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
  const moduleRef = await builder.compile();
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
