import { BusinessError } from '../../../application/errors.js';

/** Errores de negocio del módulo. La capa HTTP los traduce a códigos de estado. */
export abstract class AuthError extends Error {}

export class InvalidCredentialsError extends AuthError {
  constructor() {
    super('Correo o contraseña incorrectos');
  }
}

export class EmailTakenError extends AuthError {
  constructor() {
    super('Ya existe una cuenta con ese correo');
  }
}

export class InvalidSessionError extends AuthError {
  constructor(message = 'Tu sesión expiró. Vuelve a iniciar sesión.') {
    super(message);
  }
}

/** Otra petición del mismo cliente renovó la sesión primero; basta con reintentar. */
export class ConcurrentRefreshError extends AuthError {
  constructor() {
    super('La sesión se acaba de renovar en otra pestaña. Reintenta.');
  }
}

/**
 * El token de Google no es válido: firma, emisor, destinatario o vigencia incorrectos, o el correo
 * no está verificado en Google. Lleva `code` para que el cliente lo distinga del login normal.
 */
export class InvalidGoogleTokenError extends BusinessError {
  readonly code = 'invalid_google_token';
  constructor() {
    super('No pudimos comprobar tu cuenta de Google. Vuelve a intentarlo.');
  }
}

/** La API no tiene configurado un cliente de Google (`GOOGLE_CLIENT_ID`). */
export class GoogleLoginUnavailableError extends BusinessError {
  readonly code = 'google_login_unavailable';
  constructor() {
    super('Entrar con Google no está disponible por ahora. Usa tu correo y contraseña.');
  }
}

/**
 * Demasiados intentos seguidos (login fallido o registros desde una IP). A diferencia del resto
 * de errores de auth, lleva `code`: el cliente lo distingue y sabe cuánto esperar.
 */
export class TooManyAttemptsError extends BusinessError {
  readonly code = 'too_many_attempts';

  constructor(override readonly retryAfterSeconds: number) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    super(
      `Demasiados intentos. Vuelve a intentarlo en ${minutes === 1 ? '1 minuto' : `${minutes} minutos`}.`,
    );
  }
}
