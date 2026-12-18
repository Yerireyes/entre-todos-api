/**
 * Puertos del módulo del catálogo. El servicio depende de estas clases abstractas; Drizzle las
 * implementa y los tests usan dobles en memoria.
 */
import type { Actor, FamilySettings } from '../../../domain/index.js';

/** Con qué miembro actúa el usuario en la familia y los ajustes que fijan sus permisos. */
export interface CatalogAccess {
  actor: Actor;
  settings: FamilySettings;
}

/** Lectura de la pertenencia a una familia, que gestiona el módulo de familias. */
export abstract class CatalogAccessReader {
  /** `null` si la familia no existe o el usuario no es uno de sus miembros activos. */
  abstract find(familyId: string, userId: string): Promise<CatalogAccess | null>;
}

export interface CategoryRecord {
  id: string;
  name: string;
  icon: string | null;
}

export interface TaskRecord {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  points: number;
  estimatedMinutes: number | null;
  isDefault: boolean;
  active: boolean;
}

export interface NewTask {
  categoryId: string | null;
  name: string;
  description: string | null;
  points: number;
  estimatedMinutes: number | null;
  createdByMemberId: string;
}

/** Cambios de una tarea; un campo ausente no se toca. */
export interface TaskPatch {
  categoryId?: string | null;
  name?: string;
  description?: string | null;
  points?: number;
  estimatedMinutes?: number | null;
  active?: boolean;
}

/** La BD rechazó la tarea: la familia ya tiene otra con ese nombre. */
export class DuplicateTaskNameError extends Error {
  constructor() {
    super('La familia ya tiene una tarea con ese nombre');
  }
}

export interface NewCategory {
  name: string;
  icon: string | null;
}

/** Cambios de una categoría; un campo ausente no se toca. */
export interface CategoryPatch {
  name?: string;
  icon?: string | null;
}

/** La BD rechazó la categoría: la familia ya tiene otra con ese nombre. */
export class DuplicateCategoryNameError extends Error {
  constructor() {
    super('La familia ya tiene una categoría con ese nombre');
  }
}

/** La BD rechazó la tarea: su categoría ya no existe (se quitó mientras tanto). */
export class MissingCategoryError extends Error {
  constructor() {
    super('La categoría de la tarea ya no existe');
  }
}

/** Resultado de quitar una categoría. */
export type CategoryRemoval = 'removed' | 'not_found' | 'has_tasks';

export abstract class CatalogRepository {
  /** En el orden en que se muestran. */
  abstract listCategories(familyId: string): Promise<CategoryRecord[]>;
  abstract hasCategory(familyId: string, categoryId: string): Promise<boolean>;
  /** De menos a más puntos y, a igualdad, por nombre. */
  abstract listTasks(
    familyId: string,
    options: { includeInactive: boolean },
  ): Promise<TaskRecord[]>;
  /** Al final de la lista. @throws DuplicateCategoryNameError si el nombre ya existe. */
  abstract createCategory(familyId: string, category: NewCategory): Promise<CategoryRecord>;
  /**
   * Devuelve `null` si la categoría no pertenece a la familia.
   * @throws DuplicateCategoryNameError si el nombre nuevo ya existe en la familia.
   */
  abstract updateCategory(
    familyId: string,
    categoryId: string,
    patch: CategoryPatch,
  ): Promise<CategoryRecord | null>;
  /**
   * Bloquea las categorías de la familia, pide a `decide` el nuevo orden a partir de las actuales
   * (puede lanzar para rechazarlo) y lo guarda. Devuelve la lista ya ordenada.
   */
  abstract reorderCategories(
    familyId: string,
    decide: (currentIds: string[]) => string[],
  ): Promise<CategoryRecord[]>;
  /**
   * Quita la categoría solo si ninguna tarea (activa o no) la usa. La bloquea antes de contar,
   * así que una tarea que se crea o se mueve a ella a la vez no se queda sin categoría.
   */
  abstract removeCategory(familyId: string, categoryId: string): Promise<CategoryRemoval>;
  /**
   * @throws DuplicateTaskNameError si el nombre ya existe en la familia.
   * @throws MissingCategoryError si su categoría se quitó mientras tanto.
   */
  abstract createTask(familyId: string, task: NewTask): Promise<TaskRecord>;
  /**
   * Devuelve `null` si la tarea no pertenece a la familia.
   * @throws DuplicateTaskNameError si el nombre nuevo ya existe en la familia.
   * @throws MissingCategoryError si la categoría nueva se quitó mientras tanto.
   */
  abstract updateTask(
    familyId: string,
    taskId: string,
    patch: TaskPatch,
  ): Promise<TaskRecord | null>;
}
