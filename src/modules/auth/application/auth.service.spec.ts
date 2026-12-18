import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { REFRESH_REUSE_GRACE_MS, type AttemptWindow } from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import type { AuthConfig } from '../auth.config.js';
import {
  ConcurrentRefreshError,
  EmailTakenError,
  GoogleLoginUnavailableError,
  InvalidCredentialsError,
  InvalidGoogleTokenError,
  InvalidSessionError,
  TooManyAttemptsError,
} from './auth.errors.js';
import { AuthService, type ClientInfo } from './auth.service.js';
import {
  AccessTokens,
  AttemptCounter,
  EmailAlreadyRegisteredError,
  GoogleAccountAlreadyLinkedError,
  GoogleIdTokenVerifier,
  PasswordHasher,
  SessionsRepository,
  UsersRepository,
  type AccessTokenClaims,
  type GoogleIdentity,
  type NewGoogleUser,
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
  /** Enlaces con Google: `sub` → usuario. */
  googleLinks = new Map<string, string>();
  async findByGoogleSubject(subject: string) {
    const userId = this.googleLinks.get(subject);
    return userId ? await this.findById(userId) : null;
  }
  async createWithGoogle(user: NewGoogleUser, now: Date) {
    if (this.googleLinks.has(user.googleSubject)) throw new GoogleAccountAlreadyLinkedError();
    if (await this.findByEmail(user.email)) throw new EmailAlreadyRegisteredError();
    const row = {
      id: randomUUID(),
      email: user.email,
      name: user.name,
      passwordHash: null,
      emailVerifiedAt: now,
    };
    this.rows.push(row);
    this.googleLinks.set(user.googleSubject, row.id);
    return row;
  }
  async linkGoogle(userId: string, subject: string, options: { dropPassword: boolean; now: Date }) {
    if (this.googleLinks.has(subject)) throw new GoogleAccountAlreadyLinkedError();
    const row = (await this.findById(userId))!;
    this.googleLinks.set(subject, userId);
    row.emailVerifiedAt ??= options.now;
    if (options.dropPassword) row.passwordHash = null;
    return row;
  }
}

/** Tokens de Google de mentira: el texto del token es la clave de una identidad conocida. */
class FakeGoogle extends GoogleIdTokenVerifier {
  configured = true;
  readonly identities = new Map<string, GoogleIdentity>();
  async verify(idToken: string) {
    return this.identities.get(idToken) ?? null;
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

/** Ventanas fijas con el reloj de los tests, como las claves que caducan en Redis. */
class InMemoryAttempts extends AttemptCounter {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();
  constructor(private readonly clock: Clock) {
    super();
  }
  async peek(key: string): Promise<AttemptWindow> {
    const now = this.clock.now().getTime();
    const window = this.windows.get(key);
    if (!window || window.endsAt <= now) return { count: 0, resetInMs: 0 };
    return { count: window.count, resetInMs: window.endsAt - now };
  }
  async hit(key: string, windowMs: number) {
    const current = await this.peek(key);
    const endsAt =
      current.count === 0 ? this.clock.now().getTime() + windowMs : this.windows.get(key)!.endsAt;
    this.windows.set(key, { count: current.count + 1, endsAt });
    return this.peek(key);
  }
  async reset(key: string) {
    this.windows.delete(key);
  }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

const config: AuthConfig = {
  jwtSecret: 'x'.repeat(32),
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  googleClientIds: ['cliente-web'],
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
      new InMemoryAttempts(clock),
      new FakeGoogle(),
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

  /** Login de Ana con una contraseña equivocada, desde su IP o desde otra. */
  const failLogin = (ip = client.ip) =>
    service.login({ email: ana.email, password: randomUUID() }, { ...client, ip });

  /** Varios logins fallidos seguidos; cada uno debe dar «credenciales incorrectas». */
  const failLogins = async (times: number, ip = client.ip) => {
    for (let i = 0; i < times; i++) {
      await expect(failLogin(ip)).rejects.toThrow(InvalidCredentialsError);
    }
  };

  describe('límite de intentos de login', () => {
    beforeEach(() => service.register(ana, client));

    it('tras 5 fallos con el mismo correo e IP, rechaza incluso la contraseña correcta', async () => {
      await failLogins(5);

      const blocked = service.login({ email: ana.email, password: ana.password }, client);
      await expect(blocked).rejects.toThrow(TooManyAttemptsError);
      await expect(blocked).rejects.toMatchObject({ retryAfterSeconds: 15 * 60 });
      expect(sessions.active()).toHaveLength(1);
    });

    it('al acabar la ventana se puede volver a intentar', async () => {
      await failLogins(5);
      clock.advance(10 * 60_000);
      await expect(failLogin()).rejects.toMatchObject({ retryAfterSeconds: 5 * 60 });

      clock.advance(5 * 60_000);
      await expect(
        service.login({ email: ana.email, password: ana.password }, client),
      ).resolves.toMatchObject({ user: { email: ana.email } });
    });

    it('un acierto pone a cero los fallos de ese correo desde esa IP', async () => {
      await failLogins(4);
      await service.login({ email: ana.email, password: ana.password }, client);
      // Sin el reinicio, esta segunda tanda llegaría al límite de 5 y acabaría bloqueada.
      await failLogins(4);
      await expect(failLogin()).rejects.toThrow(InvalidCredentialsError);
    });

    it('los fallos desde otra IP no bloquean a quien tiene la cuenta', async () => {
      await failLogins(5, '203.0.113.9');

      await expect(
        service.login({ email: ana.email, password: ana.password }, client),
      ).resolves.toBeDefined();
    });

    it('tras 50 fallos desde una IP con cualquier correo, esa IP espera', async () => {
      for (let i = 0; i < 50; i++) {
        const email = `persona${i}@example.com`;
        await expect(service.login({ email, password: randomUUID() }, client)).rejects.toThrow(
          InvalidCredentialsError,
        );
      }
      await expect(
        service.login({ email: ana.email, password: ana.password }, client),
      ).rejects.toThrow(TooManyAttemptsError);
    });
  });

  describe('límite de registros', () => {
    it('acepta 10 registros por IP y hora, salgan bien o no; el 11.º espera', async () => {
      await service.register(ana, client);
      for (let i = 1; i < 10; i++) {
        const attempt = service.register({ ...ana, email: `ana${i % 2}@example.com` }, client);
        await attempt.catch(() => undefined);
      }

      const eleventh = service.register({ ...ana, email: 'nueva@example.com' }, client);
      await expect(eleventh).rejects.toThrow(TooManyAttemptsError);
      await expect(eleventh).rejects.toMatchObject({ retryAfterSeconds: 3600 });
      await expect(
        service.register({ ...ana, email: 'nueva@example.com' }, { ...client, ip: '203.0.113.9' }),
      ).resolves.toBeDefined();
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

describe('AuthService: entrar con Google', () => {
  let clock: FakeClock;
  let users: InMemoryUsers;
  let sessions: InMemorySessions;
  let google: FakeGoogle;
  let service: AuthService;
  const identity: GoogleIdentity = {
    subject: 'google-123',
    email: 'ana@example.com',
    name: 'Ana Reyes',
  };

  beforeEach(() => {
    clock = new FakeClock();
    users = new InMemoryUsers();
    sessions = new InMemorySessions();
    google = new FakeGoogle();
    google.identities.set('token-ana', identity);
    service = new AuthService(
      users,
      sessions,
      new PlainHasher(),
      new FakeAccessTokens(),
      new InMemoryAttempts(clock),
      google,
      clock,
      config,
    );
  });

  it('crea la cuenta sin contraseña, con el correo verificado, y abre una sesión', async () => {
    const result = await service.loginWithGoogle({ idToken: 'token-ana' }, client);

    expect(result.user).toMatchObject({
      email: 'ana@example.com',
      name: 'Ana Reyes',
      emailVerified: true,
    });
    expect(users.rows[0]!.passwordHash).toBeNull();
    expect(sessions.active()).toHaveLength(1);
  });

  it('la segunda vez entra en la misma cuenta, aunque cambie su correo en Google', async () => {
    const first = await service.loginWithGoogle({ idToken: 'token-ana' }, client);
    google.identities.set('token-ana-2', { ...identity, email: 'ana.nueva@example.com' });

    const second = await service.loginWithGoogle({ idToken: 'token-ana-2' }, client);

    expect(second.user.id).toBe(first.user.id);
    expect(users.rows).toHaveLength(1);
  });

  it('enlaza la cuenta con su correo: borra la contraseña y cierra sus sesiones', async () => {
    const password = randomUUID();
    const registered = await service.register(
      { email: 'ANA@example.com', name: 'Ana', password },
      client,
    );

    const result = await service.loginWithGoogle({ idToken: 'token-ana' }, client);

    expect(result.user).toMatchObject({ id: registered.user.id, name: 'Ana', emailVerified: true });
    expect(users.rows[0]!.passwordHash).toBeNull();
    // Solo queda la sesión que se acaba de abrir con Google.
    expect(sessions.active()).toHaveLength(1);
    await expect(service.refresh(registered.refreshToken, client)).rejects.toBeInstanceOf(
      InvalidSessionError,
    );
    await expect(
      service.login({ email: 'ana@example.com', password }, client),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('si otra petición crea la cuenta a la vez, entra en esa', async () => {
    const original = users.createWithGoogle.bind(users);
    // La primera vez, otra petición se adelanta justo antes de guardar.
    users.createWithGoogle = async (user, now) => {
      users.createWithGoogle = original;
      await original(user, now);
      return original(user, now);
    };

    const result = await service.loginWithGoogle({ idToken: 'token-ana' }, client);

    expect(users.rows).toHaveLength(1);
    expect(result.user.id).toBe(users.rows[0]!.id);
  });

  it('rechaza un token que no es válido y lo cuenta en el límite por IP', async () => {
    await expect(service.loginWithGoogle({ idToken: 'falso' }, client)).rejects.toBeInstanceOf(
      InvalidGoogleTokenError,
    );
    for (let i = 1; i < 50; i++) {
      await service.loginWithGoogle({ idToken: 'falso' }, client).catch(() => {});
    }
    await expect(service.loginWithGoogle({ idToken: 'token-ana' }, client)).rejects.toBeInstanceOf(
      TooManyAttemptsError,
    );
  });

  it('sin cliente de Google configurado, no está disponible', async () => {
    google.configured = false;
    await expect(service.loginWithGoogle({ idToken: 'token-ana' }, client)).rejects.toBeInstanceOf(
      GoogleLoginUnavailableError,
    );
  });
});
