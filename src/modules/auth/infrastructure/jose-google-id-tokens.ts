import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { GoogleIdTokenVerifier, type GoogleIdentity } from '../application/ports.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth.config.js';

/** Claves públicas con las que Google firma sus ID tokens (`jose` las cachea y las renueva). */
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Para los tests: claves propias en vez de las de Google. */
export const GOOGLE_JWKS = Symbol('GOOGLE_JWKS');

/**
 * Comprueba los ID tokens de Google Identity Services sin llamar a Google en cada login: firma
 * RS256 con sus claves públicas, emisor, destinatario (nuestro `GOOGLE_CLIENT_ID`) y vigencia.
 */
@Injectable()
export class JoseGoogleIdTokens extends GoogleIdTokenVerifier {
  private readonly logger = new Logger(JoseGoogleIdTokens.name);
  readonly configured: boolean;
  private readonly audience: string[];
  private readonly keys: JWTVerifyGetKey;

  constructor(
    @Inject(AUTH_CONFIG) config: AuthConfig,
    @Optional() @Inject(GOOGLE_JWKS) keys?: JWTVerifyGetKey,
  ) {
    super();
    this.audience = config.googleClientIds;
    this.configured = this.audience.length > 0;
    this.keys = keys ?? createRemoteJWKSet(new URL(GOOGLE_CERTS_URL));
  }

  async verify(idToken: string): Promise<GoogleIdentity | null> {
    if (!this.configured) return null;
    try {
      const { payload } = await jwtVerify(idToken, this.keys, {
        issuer: GOOGLE_ISSUERS,
        audience: this.audience,
        algorithms: ['RS256'],
        clockTolerance: 5,
      });
      const { sub, email, email_verified: emailVerified, name } = payload;
      // Sin correo verificado por Google no se puede enlazar ni crear la cuenta con él.
      if (typeof sub !== 'string' || typeof email !== 'string' || emailVerified !== true) {
        return null;
      }
      return {
        subject: sub,
        email: email.trim().toLowerCase(),
        name: typeof name === 'string' ? name : null,
      };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      // Sin poder descargar las claves de Google no se puede decidir: que lo vea el log.
      this.logger.error({ err: error }, 'No se pudo comprobar un ID token de Google');
      throw error;
    }
  }
}
