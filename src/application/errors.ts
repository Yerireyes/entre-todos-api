/**
 * Errores de negocio compartidos por los módulos. La capa HTTP los traduce a respuestas con un
 * filtro global (`BusinessErrorsFilter`), que elige el estado a partir del `code`.
 */
import type { ApiErrorCode } from '../contracts/index.js';

/** Base de los errores de negocio: su `code` es estable y viaja en la respuesta. */
export abstract class BusinessError extends Error {
  abstract readonly code: ApiErrorCode;
  /** Si se indica, la respuesta lleva la cabecera `Retry-After` con estos segundos. */
  readonly retryAfterSeconds?: number;
}

/**
 * La familia no existe o el usuario no es miembro activo. Es el mismo error en los dos casos:
 * así la API no revela qué familias existen. Lo usa cualquier ruta bajo `/families/:familyId`.
 */
export class FamilyNotFoundError extends BusinessError {
  readonly code = 'family_not_found';
  constructor() {
    super('No encontramos esa familia');
  }
}

/** Es miembro de la familia, pero la acción es solo para admins. */
export class NotFamilyAdminError extends BusinessError {
  readonly code = 'not_family_admin';
  constructor() {
    super('Solo un admin de la familia puede hacer esto');
  }
}

/** El miembro no existe en esa familia. */
export class MemberNotFoundError extends BusinessError {
  readonly code = 'member_not_found';
  constructor() {
    super('No encontramos ese miembro en la familia');
  }
}

/** La tarea no existe en el catálogo de esa familia. */
export class TaskNotFoundError extends BusinessError {
  readonly code = 'task_not_found';
  constructor() {
    super('No encontramos esa tarea en la familia');
  }
}
