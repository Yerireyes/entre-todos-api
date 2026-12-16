/**
 * Puertos del módulo de autenticación. El servicio depende de estas clases abstractas; la
 * infraestructura (Drizzle, node:crypto, jose, Redis) las implementa y los tests usan dobles en memoria.
 */
import type { AttemptWindow } from '../../../domain/index.js';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  /** `null` si la cuenta solo entra con un proveedor externo. */
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
}

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
}

/** El correo ya pertenece a otra cuenta. */
export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super('El correo ya está registrado');
  }
}

export abstract class UsersRepository {
  abstract findByEmail(email: string): Promise<UserRecord | null>;
  abstract findById(id: string): Promise<UserRecord | null>;
  /** @throws EmailAlreadyRegisteredError */
  abstract create(user: NewUser): Promise<UserRecord>;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
}

export interface NewSession {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ip: string | null;
}

export abstract class SessionsRepository {
  abstract create(session: NewSession): Promise<{ id: string }>;
  abstract findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  /**
   * Revoca `previousId` y crea su reemplazo, de forma atómica. Devuelve `null` si `previousId`
   * ya estaba revocada: otra petición la rotó primero.
   */
  abstract rotate(previousId: string, next: NewSession, now: Date): Promise<{ id: string } | null>;
  abstract revoke(id: string, now: Date): Promise<void>;
  abstract revokeAllForUser(userId: string, now: Date): Promise<void>;
}

export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;
  abstract verify(hash: string, password: string): Promise<boolean>;
}

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
}

export abstract class AccessTokens {
  /** Segundos de vida de cada access token. */
  abstract readonly ttlSeconds: number;
  abstract sign(claims: AccessTokenClaims): Promise<string>;
  /** `null` si el token no es válido, está vencido o no es nuestro. */
  abstract verify(token: string): Promise<AccessTokenClaims | null>;
}

/**
 * Contadores de intentos con ventana fija: la ventana empieza con el primer intento y, al acabar,
 * el contador vuelve a cero.
 */
export abstract class AttemptCounter {
  /** Estado actual del contador, sin sumar nada. */
  abstract peek(key: string): Promise<AttemptWindow>;
  /** Suma un intento (abriendo la ventana si es el primero) y devuelve el estado resultante. */
  abstract hit(key: string, windowMs: number): Promise<AttemptWindow>;
  abstract reset(key: string): Promise<void>;
}

/** Borrado de sesiones vencidas. Solo lo usa el worker. */
export abstract class ExpiredSessionsCleaner {
  /** Borra hasta `limit` sesiones que vencieron antes de `cutoff` y devuelve cuántas borró. */
  abstract deleteExpiredBefore(cutoff: Date, limit: number): Promise<number>;
}
