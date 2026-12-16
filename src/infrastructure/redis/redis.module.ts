import { Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../../config/env.js';
import { redisOptionsFromUrl } from '../queue/queues.js';

/** Cliente de Redis para usos propios de la API (fuera de las colas de BullMQ). */
export const REDIS = Symbol('REDIS');

@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV],
      useFactory: (env: Env) => {
        const redis = new Redis({
          ...redisOptionsFromUrl(env.REDIS_URL),
          // A diferencia de los workers de BullMQ, una petición HTTP no puede esperar sin fin a
          // que Redis vuelva: tras un reintento, el comando falla.
          maxRetriesPerRequest: 1,
          keyPrefix: 'entre-todos:',
        });
        // Sin este oyente, ioredis escribe cada fallo de conexión como «Unhandled error event».
        // Quien usa el cliente ya decide qué hacer si un comando falla; health informa del resto.
        const logger = new Logger('Redis');
        redis.on('error', (error: Error) => logger.warn(`Redis no responde: ${error.message}`));
        return redis;
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit();
  }
}
