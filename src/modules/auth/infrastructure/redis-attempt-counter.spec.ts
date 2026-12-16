import type { Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { RedisAttemptCounter } from './redis-attempt-counter.js';

const fail = () => Promise.reject(new Error('connect ECONNREFUSED'));

/** Redis caído: cada comando falla. */
const downRedis = { get: fail, pttl: fail, eval: fail, del: fail } as unknown as Redis;

describe('RedisAttemptCounter', () => {
  it('si Redis no responde, deja pasar en lugar de impedir el login', async () => {
    const counter = new RedisAttemptCounter(downRedis);
    const empty = { count: 0, resetInMs: 0 };

    await expect(counter.peek('login:ip:10.0.0.1')).resolves.toEqual(empty);
    await expect(counter.hit('login:ip:10.0.0.1', 60_000)).resolves.toEqual(empty);
    await expect(counter.reset('login:ip:10.0.0.1')).resolves.toBeUndefined();
  });
});
