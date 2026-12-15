/** Errores de negocio del módulo. La capa HTTP los traduce a códigos de estado. */
export abstract class FamiliesError extends Error {}

/**
 * La familia no existe o el usuario no es miembro activo. Es el mismo error en los dos casos:
 * así la API no revela qué familias existen.
 */
export class FamilyNotFoundError extends FamiliesError {
  constructor() {
    super('No encontramos esa familia');
  }
}

/** El access token sigue siendo válido, pero la cuenta se borró. */
export class AccountNotFoundError extends FamiliesError {
  constructor() {
    super('Tu cuenta ya no existe. Vuelve a iniciar sesión.');
  }
}
