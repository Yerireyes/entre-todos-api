import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ENV, type Env } from '../../config/env.js';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { Clock, SystemClock } from '../../infrastructure/time/clock.js';
import { AuthService } from './application/auth.service.js';
import {
  AccessTokens,
  AttemptCounter,
  GoogleIdTokenVerifier,
  PasswordHasher,
  SessionsRepository,
  UsersRepository,
} from './application/ports.js';
import { AUTH_CONFIG, parseAuthConfig } from './auth.config.js';
import { AuthErrorsFilter } from './http/auth-errors.filter.js';
import { AuthController } from './http/auth.controller.js';
import { AuthGuard } from './http/auth.guard.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { DrizzleSessionsRepository } from './infrastructure/drizzle-sessions.repository.js';
import { DrizzleUsersRepository } from './infrastructure/drizzle-users.repository.js';
import { JoseAccessTokens } from './infrastructure/jose-access-tokens.js';
import { JoseGoogleIdTokens } from './infrastructure/jose-google-id-tokens.js';
import { RedisAttemptCounter } from './infrastructure/redis-attempt-counter.js';

/**
 * Cuentas y sesiones: registro, login (con contraseña o con Google), rotación de refresh tokens y el guard global que protege
 * toda la API salvo las rutas marcadas con @Public().
 */
@Module({
  imports: [RedisModule],
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, inject: [ENV], useFactory: (env: Env) => parseAuthConfig(env) },
    { provide: Clock, useClass: SystemClock },
    { provide: UsersRepository, useClass: DrizzleUsersRepository },
    { provide: SessionsRepository, useClass: DrizzleSessionsRepository },
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: AccessTokens, useClass: JoseAccessTokens },
    { provide: AttemptCounter, useClass: RedisAttemptCounter },
    { provide: GoogleIdTokenVerifier, useClass: JoseGoogleIdTokens },
    { provide: APP_GUARD, useClass: AuthGuard },
    AuthService,
    AuthErrorsFilter,
  ],
  exports: [AccessTokens],
})
export class AuthModule {}
