/**
 * Dobles en memoria de los puertos del módulo, para los tests unitarios del servicio.
 * Esta carpeta no entra en el build (tsconfig.build.json la excluye).
 */
import { randomUUID } from 'node:crypto';
import {
  CatalogAccessReader,
  CatalogRepository,
  DuplicateCategoryNameError,
  DuplicateTaskNameError,
  type CatalogAccess,
  type CategoryPatch,
  type CategoryRecord,
  type CategoryRemoval,
  type NewCategory,
  type NewTask,
  type TaskPatch,
  type TaskRecord,
} from '../ports.js';

export class InMemoryCatalogAccess extends CatalogAccessReader {
  /** Clave: `${familyId}:${userId}`. */
  readonly entries = new Map<string, CatalogAccess>();

  grant(familyId: string, userId: string, access: CatalogAccess): void {
    this.entries.set(`${familyId}:${userId}`, access);
  }

  async find(familyId: string, userId: string) {
    const access = this.entries.get(`${familyId}:${userId}`);
    return access ? structuredClone(access) : null;
  }
}

export type StoredTask = TaskRecord & { familyId: string; createdByMemberId: string | null };

export type StoredCategory = CategoryRecord & { familyId: string; sortOrder: number };

export class InMemoryCatalog extends CatalogRepository {
  categories: StoredCategory[] = [];
  tasks: StoredTask[] = [];

  addCategory(familyId: string, name: string, icon: string | null = null): CategoryRecord {
    const sortOrder = Math.max(-1, ...this.ofFamily(familyId).map((c) => c.sortOrder)) + 1;
    const category = { id: randomUUID(), familyId, name, icon, sortOrder };
    this.categories.push(category);
    return publicCategory(category);
  }

  addTask(familyId: string, data: Partial<StoredTask> & { name: string }): StoredTask {
    const task: StoredTask = {
      id: randomUUID(),
      familyId,
      categoryId: null,
      description: null,
      points: 3,
      estimatedMinutes: null,
      isDefault: true,
      active: true,
      createdByMemberId: null,
      ...data,
    };
    this.tasks.push(task);
    return task;
  }

  async listCategories(familyId: string) {
    return this.ofFamily(familyId)
      .toSorted((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(publicCategory);
  }

  async hasCategory(familyId: string, categoryId: string) {
    return this.categories.some((c) => c.familyId === familyId && c.id === categoryId);
  }

  async createCategory(familyId: string, data: NewCategory) {
    this.assertUniqueCategoryName(familyId, data.name);
    return this.addCategory(familyId, data.name, data.icon);
  }

  async updateCategory(familyId: string, categoryId: string, patch: CategoryPatch) {
    const category = this.ofFamily(familyId).find((c) => c.id === categoryId);
    if (!category) return null;
    if (patch.name !== undefined) this.assertUniqueCategoryName(familyId, patch.name, categoryId);
    if (patch.name !== undefined) category.name = patch.name;
    if (patch.icon !== undefined) category.icon = patch.icon;
    return publicCategory(category);
  }

  async reorderCategories(familyId: string, decide: (currentIds: string[]) => string[]) {
    const current = await this.listCategories(familyId);
    const order = decide(current.map((c) => c.id));
    for (const category of this.ofFamily(familyId)) {
      category.sortOrder = order.indexOf(category.id);
    }
    return this.listCategories(familyId);
  }

  async removeCategory(familyId: string, categoryId: string): Promise<CategoryRemoval> {
    if (!this.ofFamily(familyId).some((c) => c.id === categoryId)) return 'not_found';
    if (this.tasks.some((t) => t.categoryId === categoryId)) return 'has_tasks';
    this.categories = this.categories.filter((c) => c.id !== categoryId);
    return 'removed';
  }

  async listTasks(familyId: string, { includeInactive }: { includeInactive: boolean }) {
    return this.tasks
      .filter((t) => t.familyId === familyId && (includeInactive || t.active))
      .toSorted((a, b) => a.points - b.points || a.name.localeCompare(b.name))
      .map(publicTask);
  }

  async createTask(familyId: string, data: NewTask) {
    this.assertUniqueName(familyId, data.name);
    const task = this.addTask(familyId, { ...data, isDefault: false });
    return publicTask(task);
  }

  async updateTask(familyId: string, taskId: string, patch: TaskPatch) {
    const task = this.tasks.find((t) => t.familyId === familyId && t.id === taskId);
    if (!task) return null;
    if (patch.name !== undefined) this.assertUniqueName(familyId, patch.name, taskId);
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) Object.assign(task, { [key]: value });
    }
    return publicTask(task);
  }

  private ofFamily(familyId: string): StoredCategory[] {
    return this.categories.filter((c) => c.familyId === familyId);
  }

  /** Como el índice único de la BD: mismo nombre sin distinguir mayúsculas. */
  private assertUniqueCategoryName(familyId: string, name: string, exceptId?: string): void {
    const taken = this.ofFamily(familyId).some(
      (c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new DuplicateCategoryNameError();
  }

  /** Como el índice único de la BD: mismo nombre sin distinguir mayúsculas. */
  private assertUniqueName(familyId: string, name: string, exceptId?: string): void {
    const taken = this.tasks.some(
      (t) =>
        t.familyId === familyId && t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new DuplicateTaskNameError();
  }
}

function publicCategory({ id, name, icon }: StoredCategory): CategoryRecord {
  return { id, name, icon };
}

function publicTask(task: StoredTask): TaskRecord {
  const { familyId: _, createdByMemberId: __, ...record } = task;
  return structuredClone(record);
}
