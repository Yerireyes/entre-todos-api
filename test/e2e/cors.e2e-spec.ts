import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENV, type Env } from '../../src/config/env.js';
import { createTestApp } from './app.js';

let app: NestFastifyApplication;
let webOrigin: string;

beforeAll(async () => {
  app = await createTestApp();
  webOrigin = app.get<Env>(ENV).WEB_ORIGIN.split(',')[0]!;
});
afterAll(async () => {
  await app?.close();
});

function preflight(origin: string, method: string) {
  return app.inject({
    method: 'OPTIONS',
    url: '/api/v1/families/00000000-0000-0000-0000-000000000000',
    headers: {
      origin,
      'access-control-request-method': method,
      'access-control-request-headers': 'authorization,content-type',
    },
  });
}

describe('CORS (e2e)', () => {
  it.each(['GET', 'POST', 'PATCH', 'DELETE'])(
    'el frontend puede hacer %s desde su origen',
    async (method) => {
      const res = await preflight(webOrigin, method);

      expect(res.statusCode).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(webOrigin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(String(res.headers['access-control-allow-methods']).split(/,\s*/)).toContain(method);
    },
  );

  it('no autoriza otros orígenes', async () => {
    const res = await preflight('https://otro-sitio.example', 'PATCH');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('expone Retry-After a las respuestas', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: webOrigin },
    });

    expect(res.headers['access-control-allow-origin']).toBe(webOrigin);
    expect(res.headers['access-control-expose-headers']).toBe('Retry-After');
  });
});
