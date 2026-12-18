/** Errores de negocio del catálogo. El filtro global los traduce a estados y conserva su `code`. */
import { BusinessError } from '../../../application/errors.js';

/** Es miembro de la familia, pero no puede editar su catálogo. */
export class CannotManageCatalogError extends BusinessError {
  readonly code = 'cannot_manage_catalog';
  constructor() {
    super('Solo un admin, o un adulto si la familia lo permite, puede editar el catálogo');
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

export class CategoryNameTakenError extends BusinessError {
  readonly code = 'category_name_taken';
  constructor() {
    super('Ya hay una categoría con ese nombre en la familia');
  }
}

/** Quitar una categoría con tareas las dejaría sin categoría sin que nadie lo decidiera. */
export class CategoryHasTasksError extends BusinessError {
  readonly code = 'category_has_tasks';
  constructor() {
    super(
      'La categoría tiene tareas (también desactivadas): muévelas a otra categoría antes de quitarla',
    );
  }
}

/** El nuevo orden no nombra exactamente las categorías actuales: la lista del cliente es vieja. */
export class CategoryOrderOutdatedError extends BusinessError {
  readonly code = 'category_order_outdated';
  constructor() {
    super('Las categorías cambiaron mientras tanto: recarga la lista y vuelve a ordenarlas');
  }
}
