/** Errores de negocio del catálogo. El filtro global los traduce a estados y conserva su `code`. */
import { BusinessError } from '../../../application/errors.js';

/** Es miembro de la familia, pero no puede editar su catálogo. */
export class CannotManageCatalogError extends BusinessError {
  readonly code = 'cannot_manage_catalog';
  constructor() {
    super('Solo un admin, o un adulto si la familia lo permite, puede editar el catálogo');
  }
}

export class TaskNotFoundError extends BusinessError {
  readonly code = 'task_not_found';
  constructor() {
    super('No encontramos esa tarea en la familia');
  }
}

/** La categoría indicada no existe o es de otra familia. */
export class CategoryNotFoundError extends BusinessError {
  readonly code = 'category_not_found';
  constructor() {
    super('No encontramos esa categoría en la familia');
  }
}

export class TaskNameTakenError extends BusinessError {
  readonly code = 'task_name_taken';
  constructor() {
    super('Ya hay una tarea con ese nombre en la familia');
  }
}
