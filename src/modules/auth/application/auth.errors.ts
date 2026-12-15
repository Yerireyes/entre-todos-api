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
