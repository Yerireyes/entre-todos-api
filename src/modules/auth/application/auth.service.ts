import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AuthUser, LoginBody, RegisterBody } from '../../../contracts/index.js';
import {
  ATTEMPT_LIMITS,
  attemptRetryAfterSeconds,
  classifyRefreshAttempt,
} from '../../../domain/index.js';
import { Clock } from '../../../infrastructure/time/clock.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth.config.js';
import {
  ConcurrentRefreshError,
  EmailTakenError,
  InvalidCredentialsError,
  InvalidSessionError,
  TooManyAttemptsError,
} from './auth.errors.js';
import {
  AccessTokens,
  AttemptCounter,
  EmailAlreadyRegisteredError,
  PasswordHasher,
  SessionsRepository,
  UsersRepository,
  type NewSession,
  type UserRecord,
} from './ports.js';
import { generateRefreshToken, hashRefreshToken } from './refresh-tokens.js';

/** Datos del cliente que abre la sesión, para que el usuario reconozca sus dispositivos. */
export interface ClientInfo {
  userAgent: string | null;
  ip: string | null;
}

export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUser;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Hash de una contraseña cualquiera, para que un correo inexistente tarde lo mismo que uno real. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly passwords: PasswordHasher,
    private readonly accessTokens: AccessTokens,
    private readonly attempts: AttemptCounter,
    private readonly clock: Clock,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async register(body: RegisterBody, client: ClientInfo): Promise<IssuedSession> {
    const limit = ATTEMPT_LIMITS.registrationsPerIp;
    const window = await this.attempts.hit(`registro:ip:${clientIp(client)}`, limit.windowMs);
    // `hit` ya contó este intento: el límite se mide con los anteriores.
    const retryAfter = attemptRetryAfterSeconds([
      { window: { ...window, count: window.count - 1 }, limit },
    ]);
    if (retryAfter !== null) throw new TooManyAttemptsError(retryAfter);

    const passwordHash = await this.passwords.hash(body.password);
    let user: UserRecord;
    try {
      user = await this.users.create({ email: body.email, name: body.name, passwordHash });
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) throw new EmailTakenError();
      throw error;
    }
    return this.startSession(user, client);
  }

  /**
   * Abre una sesión con correo y contraseña. Los fallos se cuentan por correo e IP y por IP; al
   * llegar a un límite, se rechaza sin mirar la contraseña hasta que acabe la ventana.
   */
  async login(body: LoginBody, client: ClientInfo): Promise<IssuedSession> {
    const { loginFailuresPerAccountAndIp: perAccount, loginFailuresPerIp: perIp } = ATTEMPT_LIMITS;
    const ip = clientIp(client);
    const accountKey = `login:correo-ip:${body.email}|${ip}`;
    const ipKey = `login:ip:${ip}`;

    const [accountWindow, ipWindow] = await Promise.all([
      this.attempts.peek(accountKey),
      this.attempts.peek(ipKey),
    ]);
    const retryAfter = attemptRetryAfterSeconds([
      { window: accountWindow, limit: perAccount },
      { window: ipWindow, limit: perIp },
    ]);
    if (retryAfter !== null) throw new TooManyAttemptsError(retryAfter);

    const user = await this.verifyCredentials(body);
    if (!user) {
      await Promise.all([
        this.attempts.hit(accountKey, perAccount.windowMs),
        this.attempts.hit(ipKey, perIp.windowMs),
      ]);
      throw new InvalidCredentialsError();
    }
    // El contador por IP no se reinicia: un acierto no borra los fallos con otros correos.
    await this.attempts.reset(accountKey);
    return this.startSession(user, client);
  }

  /** Cambia un refresh token por uno nuevo (rotación) y un access token fresco. */
  async refresh(refreshToken: string, client: ClientInfo): Promise<IssuedSession> {
    const now = this.clock.now();
    const session = await this.sessions.findByTokenHash(hashRefreshToken(refreshToken));

    const attempt = classifyRefreshAttempt(session, now);
    if (attempt === 'concurrent') throw new ConcurrentRefreshError();
    if (attempt === 'reused' && session) {
      // Alguien más tiene un token de esta cadena: se cierran todas las sesiones del usuario.
      this.logger.warn(
        { userId: session.userId },
        'Refresh token reutilizado: se revocan sus sesiones',
      );
      await this.sessions.revokeAllForUser(session.userId, now);
      throw new InvalidSessionError(
        'Por seguridad cerramos tus sesiones. Vuelve a iniciar sesión.',
      );
    }
    if (attempt !== 'valid' || !session) throw new InvalidSessionError();

    const user = await this.users.findById(session.userId);
    if (!user) throw new InvalidSessionError();

    const next = this.newSession(user.id, client, now);
    const rotated = await this.sessions.rotate(session.id, next.record, now);
    if (!rotated) throw new ConcurrentRefreshError();

    return this.issue(user, rotated.id, next.token, next.record.expiresAt);
  }

  /** Cierra la sesión del refresh token. Idempotente: un token desconocido no es un error. */
  async logout(refreshToken: string): Promise<void> {
    const session = await this.sessions.findByTokenHash(hashRefreshToken(refreshToken));
    if (session && !session.revokedAt) await this.sessions.revoke(session.id, this.clock.now());
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new InvalidSessionError();
    return toAuthUser(user);
  }

  /** La cuenta si la contraseña es correcta; `null` si no lo es o el correo no tiene cuenta. */
  private async verifyCredentials(body: LoginBody): Promise<UserRecord | null> {
    const user = await this.users.findByEmail(body.email);
    if (!user?.passwordHash) {
      // Igualar el tiempo de respuesta evita descubrir qué correos tienen cuenta.
      this.dummyHash ??= this.passwords.hash('contraseña-de-relleno');
      await this.passwords.verify(await this.dummyHash, body.password);
      return null;
    }
    return (await this.passwords.verify(user.passwordHash, body.password)) ? user : null;
  }

  private async startSession(user: UserRecord, client: ClientInfo): Promise<IssuedSession> {
    const next = this.newSession(user.id, client, this.clock.now());
    const { id } = await this.sessions.create(next.record);
    return this.issue(user, id, next.token, next.record.expiresAt);
  }

  private newSession(userId: string, client: ClientInfo, now: Date) {
    const { token, hash } = generateRefreshToken();
    const record: NewSession = {
      userId,
      tokenHash: hash,
      expiresAt: new Date(now.getTime() + this.config.refreshTokenTtlDays * 86_400_000),
      userAgent: client.userAgent?.slice(0, 500) ?? null,
      ip: client.ip,
    };
    return { token, record };
  }

  private async issue(
    user: UserRecord,
    sessionId: string,
    refreshToken: string,
    refreshExpiresAt: Date,
  ): Promise<IssuedSession> {
    const accessToken = await this.accessTokens.sign({ userId: user.id, sessionId });
    return {
      accessToken,
      expiresIn: this.accessTokens.ttlSeconds,
      refreshToken,
      refreshExpiresAt,
      user: toAuthUser(user),
    };
  }
}

/** IP del cliente para los contadores. Sin IP conocida, todas comparten uno. */
function clientIp(client: ClientInfo): string {
  return client.ip ?? 'desconocida';
}

function toAuthUser(user: UserRecord): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerifiedAt !== null,
  };
}
