import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { REFRESH_REUSE_GRACE_MS } from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import type { AuthConfig } from '../auth.config.js';
import {
  ConcurrentRefreshError,
  EmailTakenError,
  InvalidCredentialsError,
  InvalidSessionError,
} from './auth.errors.js';
import { AuthService, type ClientInfo } from './auth.service.js';
import {
  AccessTokens,
  EmailAlreadyRegisteredError,
  PasswordHasher,
  SessionsRepository,
  UsersRepository,
  type AccessTokenClaims,
  type NewSession,
  type NewUser,
  type UserRecord,
} from './ports.js';

// ─── Dobles en memoria ───────────────────────────────────────────────────────

class FakeClock extends Clock {
  current = new Date('2026-12-14T12:00:00Z');
  now() {
    return new Date(this.current);
  }
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

class InMemoryUsers extends UsersRepository {
  rows: UserRecord[] = [];
  async findByEmail(email: string) {
    return this.rows.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
  }
  async findById(id: string) {
    return this.rows.find((u) => u.id === id) ?? null;
  }
  async create(user: NewUser) {
    if (await this.findByEmail(user.email)) throw new EmailAlreadyRegisteredError();
    const row = { ...user, id: randomUUID(), emailVerifiedAt: null };
    this.rows.push(row);
    return row;
  }
}

interface StoredSession extends NewSession {
  id: string;
  revokedAt: Date | null;
  replacedById: string | null;
}

class InMemorySessions extends SessionsRepository {
  rows: StoredSession[] = [];
  async create(session: NewSession) {
    const row = { ...session, id: randomUUID(), revokedAt: null, replacedById: null };
    this.rows.push(row);
    return { id: row.id };
  }
  async findByTokenHash(tokenHash: string) {
    return this.rows.find((s) => s.tokenHash === tokenHash) ?? null;
  }
  async rotate(previousId: string, next: NewSession, now: Date) {
    const previous = this.rows.find((s) => s.id === previousId);
    if (!previous || previous.revokedAt) return null;
    previous.revokedAt = now;
    const created = await this.create(next);
    previous.replacedById = created.id;
    return created;
  }
  async revoke(id: string, now: Date) {
    const row = this.rows.find((s) => s.id === id);
    if (row && !row.revokedAt) row.revokedAt = now;
  }
  async revokeAllForUser(userId: string, now: Date) {
    for (const row of this.rows) if (row.userId === userId && !row.revokedAt) row.revokedAt = now;
  }
  active() {
    return this.rows.filter((s) => !s.revokedAt);
  }
}

/** "Hash" reversible: estos tests prueban el flujo, no la criptografía. */
class PlainHasher extends PasswordHasher {
  async hash(password: string) {
    return `hash:${password}`;
  }
  async verify(hash: string, password: string) {
    return hash === `hash:${password}`;
  }
}

class FakeAccessTokens extends AccessTokens {
  readonly ttlSeconds = 900;
  async sign(claims: AccessTokenClaims) {
    return JSON.stringify(claims);
  }
  async verify(token: string) {
    return JSON.parse(token) as AccessTokenClaims;
  }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

const config: AuthConfig = {
  jwtSecret: 'x'.repeat(32),
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  secureCookies: false,
};
const client: ClientInfo = { userAgent: 'vitest', ip: '127.0.0.1' };
// Contraseñas generadas: no hay credenciales escritas en el código (ni siquiera de prueba).
const ana = { email: 'ana@example.com', name: 'Ana', password: randomUUID() };

describe('AuthService', () => {
  let clock: FakeClock;
  let users: InMemoryUsers;
  let sessions: InMemorySessions;
  let service: AuthService;

  beforeEach(() => {
    clock = new FakeClock();
    users = new InMemoryUsers();
    sessions = new InMemorySessions();
    service = new AuthService(
      users,
      sessions,
      new PlainHasher(),
      new FakeAccessTokens(),
      clock,
      config,
    );
  });

  describe('registro', () => {
    it('crea la cuenta, guarda solo el hash de la contraseña y abre una sesión', async () => {
      const result = await service.register(ana, client);

      expect(result.user).toMatchObject({ email: ana.email, name: 'Ana', emailVerified: false });
      expect(users.rows[0]!.passwordHash).not.toBe(ana.password);
      expect(sessions.rows).toHaveLength(1);
      expect(sessions.rows[0]!.tokenHash).not.toBe(result.refreshToken);
      expect(result.refreshExpiresAt).toEqual(new Date('2027-01-13T12:00:00Z'));
      expect(JSON.parse(result.accessToken)).toEqual({
        userId: result.user.id,
        sessionId: sessions.rows[0]!.id,
      });
    });

    it('no permite dos cuentas con el mismo correo', async () => {
      await service.register(ana, client);
      await expect(service.register({ ...ana, name: 'Otra' }, client)).rejects.toThrow(
        EmailTakenError,
      );
    });
  });

  describe('login', () => {
    beforeEach(() => service.register(ana, client));

    it('con la contraseña correcta abre una sesión nueva', async () => {
      const result = await service.login({ email: ana.email, password: ana.password }, client);
      expect(result.user.email).toBe(ana.email);
      expect(sessions.active()).toHaveLength(2);
    });

    it('con una contraseña incorrecta falla sin decir qué estuvo mal', async () => {
      await expect(
        service.login({ email: ana.email, password: randomUUID() }, client),
      ).rejects.toThrow(InvalidCredentialsError);
    });

    it('con un correo inexistente responde el mismo error', async () => {
      await expect(
        service.login({ email: 'nadie@example.com', password: randomUUID() }, client),
      ).rejects.toThrow(InvalidCredentialsError);
    });

    it('una cuenta sin contraseña (solo Google) no entra por aquí', async () => {
      users.rows[0]!.passwordHash = null;
      await expect(
        service.login({ email: ana.email, password: ana.password }, client),
      ).rejects.toThrow(InvalidCredentialsError);
    });
  });

  describe('renovación (rotación de refresh tokens)', () => {
    it('cambia el refresh token por uno nuevo y revoca el anterior', async () => {
      const first = await service.register(ana, client);
      clock.advance(60_000);

      const second = await service.refresh(first.refreshToken, client);

      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(sessions.active()).toHaveLength(1);
      expect(sessions.rows[0]!.replacedById).toBe(sessions.rows[1]!.id);
    });

    it('un token inventado no sirve', async () => {
      await expect(service.refresh('inventado', client)).rejects.toThrow(InvalidSessionError);
    });

    it('un token vencido no sirve', async () => {
      const first = await service.register(ana, client);
      clock.advance(31 * 86_400_000);
      await expect(service.refresh(first.refreshToken, client)).rejects.toThrow(
        InvalidSessionError,
      );
    });

    it('dos pestañas que renuevan a la vez no cierran la sesión', async () => {
      const first = await service.register(ana, client);
      await service.refresh(first.refreshToken, client);
      clock.advance(REFRESH_REUSE_GRACE_MS / 2);

      await expect(service.refresh(first.refreshToken, client)).rejects.toThrow(
        ConcurrentRefreshError,
      );
      expect(sessions.active()).toHaveLength(1);
    });

    it('si un token rotado reaparece más tarde, revoca todas las sesiones del usuario', async () => {
      const stolen = await service.register(ana, client);
      const otherDevice = await service.login({ email: ana.email, password: ana.password }, client);
      await service.refresh(stolen.refreshToken, client); // el ladrón o la víctima rota primero
      clock.advance(REFRESH_REUSE_GRACE_MS + 1);

      await expect(service.refresh(stolen.refreshToken, client)).rejects.toThrow(
        InvalidSessionError,
      );
      expect(sessions.active()).toHaveLength(0);
      await expect(service.refresh(otherDevice.refreshToken, client)).rejects.toThrow(
        InvalidSessionError,
      );
    });
  });

  describe('logout', () => {
    it('revoca la sesión y el token ya no se puede renovar', async () => {
      const first = await service.register(ana, client);
      await service.logout(first.refreshToken);

      expect(sessions.active()).toHaveLength(0);
      await expect(service.refresh(first.refreshToken, client)).rejects.toThrow(
        InvalidSessionError,
      );
    });

    it('es idempotente con tokens desconocidos', async () => {
      await expect(service.logout('inventado')).resolves.toBeUndefined();
    });
  });
});
