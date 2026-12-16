/**
 * Dobles en memoria de los puertos del módulo, para los tests unitarios del servicio.
 * Esta carpeta no entra en el build (tsconfig.build.json la excluye).
 */
import { randomUUID } from 'node:crypto';
import {
  CatalogAccessReader,
  CatalogRepository,
  DuplicateTaskNameError,
  type CatalogAccess,
  type CategoryRecord,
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

export class InMemoryCatalog extends CatalogRepository {
  categories: Array<CategoryRecord & { familyId: string }> = [];
  tasks: StoredTask[] = [];

  addCategory(familyId: string, name: string): CategoryRecord {
    const category = { id: randomUUID(), familyId, name, icon: null };
    this.categories.push(category);
    return category;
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
    return this.categories
      .filter((c) => c.familyId === familyId)
      .map((c) => ({ id: c.id, name: c.name, icon: c.icon }));
  }

  async hasCategory(familyId: string, categoryId: string) {
    return this.categories.some((c) => c.familyId === familyId && c.id === categoryId);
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

  /** Como el índice único de la BD: mismo nombre sin distinguir mayúsculas. */
  private assertUniqueName(familyId: string, name: string, exceptId?: string): void {
    const taken = this.tasks.some(
      (t) =>
        t.familyId === familyId && t.id !== exceptId && t.name.toLowerCase() === name.toLowerCase(),
    );
    if (taken) throw new DuplicateTaskNameError();
  }
}

function publicTask(task: StoredTask): TaskRecord {
  const { familyId: _, createdByMemberId: __, ...record } = task;
  return structuredClone(record);
}
