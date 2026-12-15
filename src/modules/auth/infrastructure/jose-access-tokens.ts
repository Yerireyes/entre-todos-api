import { Inject, Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AccessTokens, type AccessTokenClaims } from '../application/ports.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth.config.js';

const ISSUER = 'entre-todos-api';
const AUDIENCE = 'entre-todos';
const ALGORITHM = 'HS256';

/**
 * Access tokens JWT de vida corta. Se verifican sin consultar la BD; por eso duran pocos minutos
 * y la revocación real ocurre en el refresh token.
 */
@Injectable()
export class JoseAccessTokens extends AccessTokens {
  readonly ttlSeconds: number;
  private readonly key: Uint8Array;

  constructor(@Inject(AUTH_CONFIG) config: AuthConfig) {
    super();
    this.ttlSeconds = config.accessTokenTtlSeconds;
    this.key = new TextEncoder().encode(config.jwtSecret);
  }

  sign({ userId, sessionId }: AccessTokenClaims): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<AccessTokenClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
      return { userId: payload.sub, sessionId: payload.sid };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }
}
