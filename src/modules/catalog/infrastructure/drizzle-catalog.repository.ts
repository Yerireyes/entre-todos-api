import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import { isUniqueViolation } from '../../../infrastructure/database/errors.js';
import { definedOnly } from '../../../infrastructure/database/patch.js';
import { taskCategories, tasks } from '../../../infrastructure/database/schema.js';
import {
  CatalogRepository,
  DuplicateTaskNameError,
  type CategoryRecord,
  type NewTask,
  type TaskPatch,
  type TaskRecord,
} from '../application/ports.js';

const taskColumns = {
  id: tasks.id,
  categoryId: tasks.categoryId,
  name: tasks.name,
  description: tasks.description,
  points: tasks.points,
  estimatedMinutes: tasks.estimatedMinutes,
  isDefault: tasks.isDefault,
  active: tasks.active,
};

@Injectable()
export class DrizzleCatalogRepository extends CatalogRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  listCategories(familyId: string): Promise<CategoryRecord[]> {
    return this.db
      .select({ id: taskCategories.id, name: taskCategories.name, icon: taskCategories.icon })
      .from(taskCategories)
      .where(eq(taskCategories.familyId, familyId))
      .orderBy(asc(taskCategories.sortOrder), asc(taskCategories.name));
  }

  async hasCategory(familyId: string, categoryId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: taskCategories.id })
      .from(taskCategories)
      .where(and(eq(taskCategories.id, categoryId), eq(taskCategories.familyId, familyId)))
      .limit(1);
    return row !== undefined;
  }

  listTasks(familyId: string, { includeInactive }: { includeInactive: boolean }) {
    return this.db
      .select(taskColumns)
      .from(tasks)
      .where(
        and(eq(tasks.familyId, familyId), includeInactive ? undefined : eq(tasks.active, true)),
      )
      .orderBy(asc(tasks.points), asc(tasks.name), asc(tasks.id));
  }

  async createTask(familyId: string, task: NewTask): Promise<TaskRecord> {
    const [created] = await withUniqueName(() =>
      this.db
        .insert(tasks)
        .values({ ...task, familyId })
        .returning(taskColumns),
    );
    return created!;
  }

  async updateTask(familyId: string, taskId: string, patch: TaskPatch): Promise<TaskRecord | null> {
    const [updated] = await withUniqueName(() =>
      this.db
        .update(tasks)
        .set(definedOnly(patch))
        .where(and(eq(tasks.id, taskId), eq(tasks.familyId, familyId)))
        .returning(taskColumns),
    );
    return updated ?? null;
  }
}

/** Traduce la violación de `tasks_family_name_lower_key` al error del puerto. */
async function withUniqueName<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateTaskNameError();
    throw error;
  }
}
