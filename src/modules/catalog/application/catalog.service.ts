import { Injectable } from '@nestjs/common';
import { FamilyNotFoundError } from '../../../application/errors.js';
import type {
  CatalogTask,
  CreateTaskBody,
  FamilyCatalog,
  UpdateTaskBody,
} from '../../../contracts/index.js';
import { canManageCatalog } from '../../../domain/index.js';
import {
  CannotManageCatalogError,
  CategoryNotFoundError,
  TaskNameTakenError,
  TaskNotFoundError,
} from './catalog.errors.js';
import {
  CatalogAccessReader,
  CatalogRepository,
  DuplicateTaskNameError,
  type CatalogAccess,
  type TaskRecord,
} from './ports.js';

/**
 * El catálogo de tareas de cada familia: lo ve cualquier miembro y lo editan quienes tienen
 * permiso (`canManageCatalog`). Las tareas no se borran: tienen historial, así que se desactivan.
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
      categories: categories.map(({ id, name, icon }) => ({ id, name, icon })),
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

  /** Las categorías no se borran, así que basta con comprobarla antes de guardar. */
  private async assertCategory(familyId: string, categoryId: string | null): Promise<void> {
    if (categoryId && !(await this.catalog.hasCategory(familyId, categoryId))) {
      throw new CategoryNotFoundError();
    }
  }
}

/** La unicidad del nombre la garantiza la BD: dos altas simultáneas no pueden colarse. */
async function uniqueName<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof DuplicateTaskNameError) throw new TaskNameTakenError();
    throw error;
  }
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
