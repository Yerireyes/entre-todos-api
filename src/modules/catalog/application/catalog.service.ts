import { Injectable } from '@nestjs/common';
import { FamilyNotFoundError, TaskNotFoundError } from '../../../application/errors.js';
import type {
  CatalogCategory,
  CatalogTask,
  CategoryList,
  CreateCategoryBody,
  CreateTaskBody,
  FamilyCatalog,
  ReorderCategoriesBody,
  UpdateCategoryBody,
  UpdateTaskBody,
} from '../../../contracts/index.js';
import { canManageCatalog, isCompleteCategoryOrder } from '../../../domain/index.js';
import {
  CannotManageCatalogError,
  CategoryHasTasksError,
  CategoryNameTakenError,
  CategoryNotFoundError,
  CategoryOrderOutdatedError,
  TaskNameTakenError,
} from './catalog.errors.js';
import {
  CatalogAccessReader,
  CatalogRepository,
  DuplicateCategoryNameError,
  DuplicateTaskNameError,
  MissingCategoryError,
  type CatalogAccess,
  type CategoryRecord,
  type TaskRecord,
} from './ports.js';

/**
 * El catálogo de tareas de cada familia: lo ve cualquier miembro y lo editan quienes tienen
 * permiso (`canManageCatalog`). Las tareas no se borran: tienen historial, así que se desactivan.
 * Las categorías sí se quitan, pero solo vacías.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly access: CatalogAccessReader,
    private readonly catalog: CatalogRepository,
  ) {}

  /** Categorías y tareas. Quien no puede editar el catálogo solo ve las tareas activas. */
  async get(userId: string, familyId: string): Promise<FamilyCatalog> {
    const access = await this.requireMember(userId, familyId);
    const canManage = canManageCatalog(access.actor, access.settings);
    const [categories, tasks] = await Promise.all([
      this.catalog.listCategories(familyId),
      this.catalog.listTasks(familyId, { includeInactive: canManage }),
    ]);
    return {
      canManage,
      categories: categories.map(toCategory),
      tasks: tasks.map(toTask),
    };
  }

  async createTask(userId: string, familyId: string, body: CreateTaskBody): Promise<CatalogTask> {
    const { actor } = await this.requireManager(userId, familyId);
    await this.assertCategory(familyId, body.categoryId);
    const task = await uniqueName(() =>
      this.catalog.createTask(familyId, { ...body, createdByMemberId: actor.memberId }),
    );
    return toTask(task);
  }

  /** Edita una tarea, también para desactivarla o reactivarla. */
  async updateTask(
    userId: string,
    familyId: string,
    taskId: string,
    body: UpdateTaskBody,
  ): Promise<CatalogTask> {
    await this.requireManager(userId, familyId);
    if (body.categoryId) await this.assertCategory(familyId, body.categoryId);
    const task = await uniqueName(() => this.catalog.updateTask(familyId, taskId, body));
    if (!task) throw new TaskNotFoundError();
    return toTask(task);
  }

  async createCategory(
    userId: string,
    familyId: string,
    body: CreateCategoryBody,
  ): Promise<CatalogCategory> {
    await this.requireManager(userId, familyId);
    const category = await uniqueCategoryName(() => this.catalog.createCategory(familyId, body));
    return toCategory(category);
  }

  /** Renombra la categoría o cambia su icono. */
  async updateCategory(
    userId: string,
    familyId: string,
    categoryId: string,
    body: UpdateCategoryBody,
  ): Promise<CatalogCategory> {
    await this.requireManager(userId, familyId);
    const category = await uniqueCategoryName(() =>
      this.catalog.updateCategory(familyId, categoryId, body),
    );
    if (!category) throw new CategoryNotFoundError();
    return toCategory(category);
  }

  /**
   * Guarda el orden en que se muestran. La lista debe tener todas las categorías actuales: si
   * alguien creó o quitó una mientras tanto, se rechaza para no dejar una fuera de sitio.
   */
  async reorderCategories(
    userId: string,
    familyId: string,
    { categoryIds }: ReorderCategoriesBody,
  ): Promise<CategoryList> {
    await this.requireManager(userId, familyId);
    const categories = await this.catalog.reorderCategories(familyId, (currentIds) => {
      if (!isCompleteCategoryOrder(currentIds, categoryIds)) throw new CategoryOrderOutdatedError();
      return categoryIds;
    });
    return { categories: categories.map(toCategory) };
  }

  /** Solo se quita una categoría sin tareas (también desactivadas). */
  async removeCategory(userId: string, familyId: string, categoryId: string): Promise<void> {
    await this.requireManager(userId, familyId);
    const result = await this.catalog.removeCategory(familyId, categoryId);
    if (result === 'not_found') throw new CategoryNotFoundError();
    if (result === 'has_tasks') throw new CategoryHasTasksError();
  }

  /** @throws FamilyNotFoundError si no existe o el usuario no es miembro activo (404). */
  private async requireMember(userId: string, familyId: string): Promise<CatalogAccess> {
    const access = await this.access.find(familyId, userId);
    if (!access) throw new FamilyNotFoundError();
    return access;
  }

  /** @throws CannotManageCatalogError si es miembro pero no puede editar el catálogo (403). */
  private async requireManager(userId: string, familyId: string): Promise<CatalogAccess> {
    const access = await this.requireMember(userId, familyId);
    if (!canManageCatalog(access.actor, access.settings)) throw new CannotManageCatalogError();
    return access;
  }

  /**
   * Comprueba la categoría antes de guardar, para responder sin intentar el cambio. Si se quita
   * justo después, la BD rechaza la tarea (`MissingCategoryError`).
   */
  private async assertCategory(familyId: string, categoryId: string | null): Promise<void> {
    if (categoryId && !(await this.catalog.hasCategory(familyId, categoryId))) {
      throw new CategoryNotFoundError();
    }
  }
}

/**
 * La unicidad del nombre y que la categoría exista los garantiza la BD: dos cambios simultáneos
 * no pueden colarse.
 */
async function uniqueName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof DuplicateTaskNameError) throw new TaskNameTakenError();
    if (error instanceof MissingCategoryError) throw new CategoryNotFoundError();
    throw error;
  }
}

async function uniqueCategoryName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof DuplicateCategoryNameError) throw new CategoryNameTakenError();
    throw error;
  }
}

function toCategory({ id, name, icon }: CategoryRecord): CatalogCategory {
  return { id, name, icon };
}

function toTask(task: TaskRecord): CatalogTask {
  return {
    id: task.id,
    categoryId: task.categoryId,
    name: task.name,
    description: task.description,
    points: task.points,
    estimatedMinutes: task.estimatedMinutes,
    isDefault: task.isDefault,
    active: task.active,
  };
}
