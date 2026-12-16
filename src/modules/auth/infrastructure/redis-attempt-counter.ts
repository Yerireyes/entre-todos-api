import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AttemptWindow } from '../../../domain/index.js';
import { REDIS } from '../../../infrastructure/redis/redis.module.js';
import { AttemptCounter } from '../application/ports.js';

/** Suma uno y, si es el primer intento, abre la ventana. Atómico: nadie se cuela entre medias. */
const HIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('PTTL', KEYS[1])}
`;

const EMPTY: AttemptWindow = { count: 0, resetInMs: 0 };

/**
 * Contadores en Redis: una clave por contador que caduca al acabar la ventana.
 *
 * Si Redis no responde, se deja pasar (se registra un aviso): la protección contra fuerza bruta
 * no debe impedir que la familia entre. Health ya informa de Redis caído.
 */
@Injectable()
export class RedisAttemptCounter extends AttemptCounter {
  private readonly logger = new Logger(RedisAttemptCounter.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {
    super();
  }

  async peek(key: string): Promise<AttemptWindow> {
    return this.safely(async () => {
      const [count, ttl] = await Promise.all([
        this.redis.get(redisKey(key)),
        this.redis.pttl(redisKey(key)),
      ]);
      return toWindow(Number(count ?? 0), ttl);
    });
  }

  async hit(key: string, windowMs: number): Promise<AttemptWindow> {
    return this.safely(async () => {
      const [count, ttl] = (await this.redis.eval(HIT_SCRIPT, 1, redisKey(key), windowMs)) as [
        number,
        number,
      ];
      return toWindow(count, ttl);
    });
  }

  async reset(key: string): Promise<void> {
    await this.safely(async () => {
      await this.redis.del(redisKey(key));
      return EMPTY;
    });
  }

  private async safely(command: () => Promise<AttemptWindow>): Promise<AttemptWindow> {
    try {
      return await command();
    } catch (error) {
      this.logger.warn({ err: error }, 'Redis no responde: no se aplican límites de intentos');
      return EMPTY;
    }
  }
}

const redisKey = (key: string) => `intentos:${key}`;

/** `PTTL` da -2 si la clave no existe y -1 si no caduca (no debería pasar). */
function toWindow(count: number, ttl: number): AttemptWindow {
  return ttl > 0 ? { count, resetInMs: ttl } : EMPTY;
}
