import { randomInt, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, uniqueEmail } from './app.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createTestApp({ attemptLimits: true });
});
afterAll(async () => {
  await app?.close();
});

/**
 * IP al azar para cada caso: los contadores viven en Redis y sobreviven entre ejecuciones (hasta
 * una hora), así que dos corridas seguidas no deben compartirlos.
 */
const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

function post(url: string, ip: string, payload: object) {
  return app.inject({ method: 'POST', url: `/api/v1/auth/${url}`, remoteAddress: ip, payload });
}

async function registerFrom(ip: string) {
  const account = { email: uniqueEmail('limites'), name: 'Ana', password: randomUUID() };
  const res = await post('register', ip, account);
  expect(res.statusCode).toBe(201);
  return account;
}

async function failLogins(times: number, ip: string, email: string) {
  for (let i = 0; i < times; i++) {
    const res = await post('login', ip, { email, password: randomUUID() });
    expect(res.statusCode).toBe(401);
  }
}

describe('límites de intentos (e2e)', () => {
  it('login: tras 5 fallos desde una IP, esa IP espera aunque acierte; otra IP entra', async () => {
    const ip = randomIp();
    const ana = await registerFrom(ip);
    await failLogins(5, ip, ana.email);

    const blocked = await post('login', ip, { email: ana.email, password: ana.password });
    expect(blocked.statusCode).toBe(429);
    expect(JSON.parse(blocked.body)).toMatchObject({
      statusCode: 429,
      code: 'too_many_attempts',
      message: 'Demasiados intentos. Vuelve a intentarlo en 15 minutos.',
    });
    const retryAfter = Number(blocked.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(14 * 60);
    expect(retryAfter).toBeLessThanOrEqual(15 * 60);

    const otherIp = await post('login', randomIp(), { email: ana.email, password: ana.password });
    expect(otherIp.statusCode).toBe(200);
  });

  it('login: un acierto pone a cero los fallos de ese correo desde esa IP', async () => {
    const ip = randomIp();
    const ana = await registerFrom(ip);
    await failLogins(4, ip, ana.email);
    const ok = await post('login', ip, { email: ana.email, password: ana.password });
    expect(ok.statusCode).toBe(200);

    await failLogins(5, ip, ana.email);
    const blocked = await post('login', ip, { email: ana.email, password: ana.password });
    expect(blocked.statusCode).toBe(429);
  });

  it('registro: 10 por IP y hora; el 11.º espera y otra IP sigue pudiendo', async () => {
    const ip = randomIp();
    for (let i = 0; i < 10; i++) await registerFrom(ip);

    const eleventh = await post('register', ip, {
      email: uniqueEmail('limites'),
      name: 'Ana',
      password: randomUUID(),
    });
    expect(eleventh.statusCode).toBe(429);
    expect(JSON.parse(eleventh.body)).toMatchObject({ code: 'too_many_attempts' });
    expect(Number(eleventh.headers['retry-after'])).toBeLessThanOrEqual(3600);

    await registerFrom(randomIp());
  });
});
