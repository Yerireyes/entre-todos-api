import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { WorkerModule } from './worker.module.js';

/**
 * Proceso worker: mismo código que la API, sin servidor HTTP. Se escala por separado
 * (más réplicas si las colas crecen) y un fallo aquí no afecta a las peticiones de usuarios.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
}

await bootstrap();
