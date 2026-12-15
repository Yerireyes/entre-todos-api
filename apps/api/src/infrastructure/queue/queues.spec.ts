import { describe, expect, it } from 'vitest';
import { redisOptionsFromUrl } from './queues.js';

describe('redisOptionsFromUrl', () => {
  it('interpreta host, puerto, credenciales y base de datos', () => {
    expect(redisOptionsFromUrl('redis://user:p%40ss@cache.local:6380/2')).toEqual({
      host: 'cache.local',
      port: 6380,
      username: 'user',
      password: 'p@ss',
      db: 2,
      tls: undefined,
      maxRetriesPerRequest: null,
    });
  });

  it('activa TLS con rediss:// y usa el puerto por defecto', () => {
    expect(redisOptionsFromUrl('rediss://default:secreto@upstash.io')).toMatchObject({
      port: 6379,
      tls: {},
      db: undefined,
    });
  });
});
