import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AuthConfig } from '../auth.config.js';
import { JoseGoogleIdTokens } from './jose-google-id-tokens.js';

const CLIENT_ID = 'cliente-web.apps.googleusercontent.com';
const config = (googleClientIds: string[]): AuthConfig => ({
  jwtSecret: 'x'.repeat(32),
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  googleClientIds,
  secureCookies: false,
});

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let google: Keys;
let impostor: Keys;
let verifier: JoseGoogleIdTokens;

beforeAll(async () => {
  google = await generateKeyPair('RS256');
  impostor = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(google.publicKey)), kid: 'google-1', alg: 'RS256' };
  verifier = new JoseGoogleIdTokens(config([CLIENT_ID]), createLocalJWKSet({ keys: [jwk] }));
});

/** Un ID token como los de Google, con lo que se quiera cambiar. */
function idToken(
  claims: JWTPayload = {},
  {
    key = google.privateKey,
    expiresIn = '1h',
  }: { key?: Keys['privateKey']; expiresIn?: string } = {},
) {
  return new SignJWT({
    iss: 'https://accounts.google.com',
    aud: CLIENT_ID,
    sub: 'google-123',
    email: 'Ana@Example.com',
    email_verified: true,
    name: 'Ana',
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'google-1' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

describe('JoseGoogleIdTokens', () => {
  it('acepta un token de Google para nuestro cliente y normaliza el correo', async () => {
    expect(await verifier.verify(await idToken())).toEqual({
      subject: 'google-123',
      email: 'ana@example.com',
      name: 'Ana',
    });
  });

  it('también con el emisor sin https y sin nombre', async () => {
    expect(
      await verifier.verify(await idToken({ iss: 'accounts.google.com', name: undefined })),
    ).toEqual({
      subject: 'google-123',
      email: 'ana@example.com',
      name: null,
    });
  });

  it('rechaza tokens de otro cliente, de otro emisor, vencidos o mal firmados', async () => {
    for (const token of [
      await idToken({ aud: 'otro-cliente' }),
      await idToken({ iss: 'https://evil.example' }),
      await idToken({}, { expiresIn: '-1h' }),
      await idToken({}, { key: impostor.privateKey }),
      'no-es-un-jwt',
    ]) {
      expect(await verifier.verify(token)).toBeNull();
    }
  });

  it('rechaza un correo sin verificar en Google', async () => {
    expect(await verifier.verify(await idToken({ email_verified: false }))).toBeNull();
    expect(await verifier.verify(await idToken({ email: undefined }))).toBeNull();
  });

  it('sin cliente configurado, no está disponible', async () => {
    const off = new JoseGoogleIdTokens(config([]), verifier['keys']);
    expect(off.configured).toBe(false);
    expect(await off.verify(await idToken())).toBeNull();
  });
});
