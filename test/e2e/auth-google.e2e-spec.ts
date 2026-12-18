import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, AuthResponse } from '../../src/contracts/index.js';
import type { Database } from '../../src/infrastructure/database/client.js';
import { oauthAccounts, users } from '../../src/infrastructure/database/schema.js';
import {
  GoogleIdTokenVerifier,
  type GoogleIdentity,
} from '../../src/modules/auth/application/ports.js';
import { createTestApp, ownerDb, uniqueEmail } from './app.js';

/** Tokens de Google de mentira: el texto del token es la clave de una identidad. */
class FakeGoogle extends GoogleIdTokenVerifier {
  constructor(
    readonly configured: boolean,
    readonly identities = new Map<string, GoogleIdentity>(),
  ) {
    super();
  }
  async verify(idToken: string) {
    return this.identities.get(idToken) ?? null;
  }
}

const google = new FakeGoogle(true);
let app: NestFastifyApplication;
let db: Database;

beforeAll(async () => {
  app = await createTestApp({ google });
  db = ownerDb();
});
afterAll(async () => {
  await app?.close();
});

const json = <T>(res: { body: string }) => JSON.parse(res.body) as T;
const refreshCookie = (res: { cookies: Array<{ name: string; value: string }> }) =>
  res.cookies.find((c) => c.name === 'et_refresh')?.value;

/** Una identidad de Google nueva y el token que la representa. */
function googleAccount(email = uniqueEmail('ana'), name: string | null = 'Ana Reyes') {
  const token = randomUUID();
  const identity = { subject: randomUUID(), email, name };
  google.identities.set(token, identity);
  return { token, identity };
}

const loginWithGoogle = (idToken: string) =>
  app.inject({ method: 'POST', url: '/api/v1/auth/google', payload: { idToken } });

describe('entrar con Google (e2e)', () => {
  it('crea la cuenta sin contraseña y abre una sesión como el login', async () => {
    const { token, identity } = googleAccount();

    const res = await loginWithGoogle(token);

    expect(res.statusCode).toBe(200);
    const body = json<AuthResponse>(res);
    expect(body.user).toMatchObject({
      email: identity.email,
      name: 'Ana Reyes',
      emailVerified: true,
    });
    expect(refreshCookie(res)).toMatch(/^[\w-]{43}$/);

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(json<AuthResponse['user']>(me).id).toBe(body.user.id);

    const [stored] = await db.select().from(users).where(eq(users.id, body.user.id));
    expect(stored!.passwordHash).toBeNull();
    const links = await db
      .select()
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, body.user.id));
    expect(links).toMatchObject([{ provider: 'google', providerAccountId: identity.subject }]);

    // La segunda vez entra en la misma cuenta.
    const again = await loginWithGoogle(token);
    expect(json<AuthResponse>(again).user.id).toBe(body.user.id);
  });

  it('enlaza la cuenta con contraseña del mismo correo: la borra y cierra sus sesiones', async () => {
    const email = uniqueEmail('beto');
    const password = randomUUID();
    const registered = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: email.toUpperCase(), name: 'Beto', password },
    });
    const { user } = json<AuthResponse>(registered);
    const { token } = googleAccount(email, 'Roberto');

    const res = await loginWithGoogle(token);

    expect(res.statusCode).toBe(200);
    // Misma cuenta, con su nombre de siempre.
    expect(json<AuthResponse>(res).user).toMatchObject({
      id: user.id,
      name: 'Beto',
      emailVerified: true,
    });

    const oldSession = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      cookies: { et_refresh: refreshCookie(registered)! },
    });
    expect(oldSession.statusCode).toBe(401);

    const withPassword = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    });
    expect(withPassword.statusCode).toBe(401);
  });

  it('una cuenta creada con Google no se puede volver a registrar con contraseña', async () => {
    const { token, identity } = googleAccount();
    await loginWithGoogle(token);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email: identity.email, name: 'Otra', password: randomUUID() },
    });
    expect(res.statusCode).toBe(409);
  });

  it('dos entradas a la vez con la misma cuenta nueva acaban en la misma cuenta', async () => {
    // No garantiza que coincidan en la BD: la carrera forzada (y el reintento que la resuelve)
    // está en el test unitario del servicio. Aquí se comprueba el resultado de punta a punta.
    const { token } = googleAccount();

    const responses = await Promise.all([loginWithGoogle(token), loginWithGoogle(token)]);

    expect(responses.map((r) => r.statusCode)).toEqual([200, 200]);
    const [a, b] = responses.map((r) => json<AuthResponse>(r).user.id);
    expect(a).toBe(b);
  });

  it('un token que no es válido da 401 invalid_google_token; sin token, 400', async () => {
    const res = await loginWithGoogle('token-falso');
    expect(res.statusCode).toBe(401);
    expect(json<ApiError>(res).code).toBe('invalid_google_token');

    const empty = await app.inject({ method: 'POST', url: '/api/v1/auth/google', payload: {} });
    expect(empty.statusCode).toBe(400);
  });
});

describe('entrar con Google sin configurar (e2e)', () => {
  let unconfigured: NestFastifyApplication;
  beforeAll(async () => {
    unconfigured = await createTestApp({ google: new FakeGoogle(false) });
  });
  afterAll(async () => {
    await unconfigured?.close();
  });

  it('responde 503 google_login_unavailable', async () => {
    const res = await unconfigured.inject({
      method: 'POST',
      url: '/api/v1/auth/google',
      payload: { idToken: 'cualquiera' },
    });
    expect(res.statusCode).toBe(503);
    expect(json<ApiError>(res).code).toBe('google_login_unavailable');
  });
});
