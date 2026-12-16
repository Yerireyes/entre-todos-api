import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD_MIN_LENGTH } from '../../src/domain/index.js';
import { createTestApp, uniqueEmail } from './app.js';

let app: NestFastifyApplication;

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app?.close();
});

const json = <T = Record<string, unknown>>(res: { body: string }) => JSON.parse(res.body) as T;

/** Valor de la cookie `et_refresh` de una respuesta, o `undefined`. */
function refreshCookie(res: { cookies: Array<{ name: string; value: string }> }) {
  return res.cookies.find((c) => c.name === 'et_refresh');
}

// Contraseñas generadas: no hay credenciales escritas en el código (ni siquiera de prueba).
async function register(email = uniqueEmail('ana'), password = randomUUID()) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, name: 'Ana', password },
  });
  return { res, email, password };
}

describe('auth (e2e)', () => {
  it('registro: devuelve el access token y deja el refresh token en una cookie segura', async () => {
    const { res, email } = await register();

    expect(res.statusCode).toBe(201);
    const body = json<{ accessToken: string; tokenType: string; expiresIn: number; user: object }>(
      res,
    );
    expect(body).toMatchObject({
      tokenType: 'Bearer',
      expiresIn: 900,
      user: { email, name: 'Ana' },
    });
    expect(body).not.toHaveProperty('refreshToken');

    const header = String(res.headers['set-cookie']);
    expect(header).toMatch(/et_refresh=[\w-]{43};/);
    expect(header).toContain('HttpOnly');
    expect(header).toContain('SameSite=Strict');
    expect(header).toContain('Path=/api/v1/auth');
  });

  it('registro: valida los datos y no repite correos (sin importar mayúsculas)', async () => {
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: 'no-es-correo', name: '', password: 'a'.repeat(PASSWORD_MIN_LENGTH - 1) },
    });
    expect(invalid.statusCode).toBe(400);
    expect(
      json<{ issues: Array<{ path: string }> }>(invalid)
        .issues.map((i) => i.path)
        .toSorted(),
    ).toEqual(['email', 'name', 'password']);

    // El nombre de la cuenta pasa a ser el del fundador: mismas reglas que un miembro (2 a 40).
    for (const name of ['A', 'a'.repeat(41)]) {
      const badName = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { email: uniqueEmail('nombre'), name, password: randomUUID() },
      });
      expect(badName.statusCode).toBe(400);
      expect(json<{ issues: Array<{ path: string }> }>(badName).issues.map((i) => i.path)).toEqual([
        'name',
      ]);
    }

    const { email } = await register();
    const duplicated = await register(email.toUpperCase());
    expect(duplicated.res.statusCode).toBe(409);
  });

  it('login + /me: el access token identifica al usuario', async () => {
    const { email, password } = await register();

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: randomUUID() },
    });
    expect(wrong.statusCode).toBe(401);

    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: `  ${email.toUpperCase()} `, password },
    });
    expect(login.statusCode).toBe(200);
    const { accessToken } = json<{ accessToken: string }>(login);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(json(me)).toMatchObject({ email, emailVerified: false });
  });

  it('las rutas protegidas exigen un access token válido; las públicas no', async () => {
    const without = await app.inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(without.statusCode).toBe(401);

    const forged = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.' },
    });
    expect(forged.statusCode).toBe(401);

    const catalog = await app.inject({ method: 'GET', url: '/api/v1/catalog/default' });
    expect(catalog.statusCode).toBe(200);
  });

  it('refresh: rota la cookie y detecta la reutilización de un token viejo', async () => {
    const { res } = await register();
    const first = refreshCookie(res)!.value;

    const renewed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { et_refresh: first },
    });
    expect(renewed.statusCode).toBe(200);
    const second = refreshCookie(renewed)!.value;
    expect(second).not.toBe(first);

    // Reusar el primero enseguida es una carrera entre pestañas: 409, la sesión sigue viva.
    const race = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { et_refresh: first },
    });
    expect(race.statusCode).toBe(409);

    const stillValid = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { et_refresh: second },
    });
    expect(stillValid.statusCode).toBe(200);
  });

  it('refresh: dos renovaciones simultáneas con el mismo token solo rotan una vez', async () => {
    const { res } = await register();
    const token = refreshCookie(res)!.value;

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        app.inject({ method: 'POST', url: '/api/v1/auth/refresh', cookies: { et_refresh: token } }),
      ),
    );

    const statuses = results.map((r) => r.statusCode).toSorted();
    expect(statuses).toEqual([200, 409, 409, 409, 409]);
  });

  it('logout: borra la cookie y el refresh token deja de servir', async () => {
    const { res } = await register();
    const token = refreshCookie(res)!.value;

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { et_refresh: token },
    });
    expect(logout.statusCode).toBe(204);
    expect(refreshCookie(logout)?.value).toBe('');

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { et_refresh: token },
    });
    expect(afterLogout.statusCode).toBe(401);

    const noCookie = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh' });
    expect(noCookie.statusCode).toBe(401);
  });
});
