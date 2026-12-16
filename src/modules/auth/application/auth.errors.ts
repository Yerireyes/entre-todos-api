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
