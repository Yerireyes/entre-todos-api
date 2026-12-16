import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { ENV, parseEnv, type Env } from './config/env.js';
import { loadDotEnv } from './config/load-env.js';
import { configureHttp } from './infrastructure/http/configure-http.js';
import { setupOpenApi } from './infrastructure/http/openapi.js';

async function bootstrap(): Promise<void> {
  loadDotEnv();
  // Con `true` se creería cualquier X-Forwarded-For y el límite de intentos por IP se podría
  // esquivar: solo se confía en los saltos de nuestros proxies (Railway, y Vercel si reenvía).
  const { TRUST_PROXY } = parseEnv();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    // Equivale a `trustProxy: <número>` de Fastify (los tipos del adaptador no lo admiten).
    new FastifyAdapter({ trustProxy: (_address, hop) => hop < TRUST_PROXY }),
    { bufferLogs: true },
  );
  app.useLogger(app.get(Logger));

  const env = app.get<Env>(ENV);
  await configureHttp(app);
  app.enableCors({
    origin: env.WEB_ORIGIN.split(','),
    credentials: true,
    // El navegador oculta las cabeceras no estándar: el cliente necesita saber cuánto esperar (429).
    exposedHeaders: ['Retry-After'],
  });
  app.enableShutdownHooks();
  setupOpenApi(app);

  await app.listen({ port: env.PORT, host: '0.0.0.0' });
}

await bootstrap();
