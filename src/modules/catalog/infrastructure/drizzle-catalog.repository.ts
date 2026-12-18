import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Database, DbExecutor } from '../../../infrastructure/database/client.js';
import { DATABASE } from '../../../infrastructure/database/database.module.js';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../../../infrastructure/database/errors.js';
import { definedOnly } from '../../../infrastructure/database/patch.js';
import { taskCategories, tasks } from '../../../infrastructure/database/schema.js';
import {
  CatalogRepository,
  DuplicateCategoryNameError,
  DuplicateTaskNameError,
  MissingCategoryError,
  type CategoryPatch,
  type CategoryRecord,
  type CategoryRemoval,
  type NewCategory,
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

const categoryColumns = {
  id: taskCategories.id,
  name: taskCategories.name,
  icon: taskCategories.icon,
};

@Injectable()
export class DrizzleCatalogRepository extends CatalogRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  listCategories(familyId: string): Promise<CategoryRecord[]> {
    return selectCategories(this.db, familyId);
  }

  async hasCategory(familyId: string, categoryId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: taskCategories.id })
      .from(taskCategories)
      .where(and(eq(taskCategories.id, categoryId), eq(taskCategories.familyId, familyId)))
      .limit(1);
    return row !== undefined;
  }

  async createCategory(familyId: string, category: NewCategory): Promise<CategoryRecord> {
    // Al final: una más que la última. Dos altas a la vez pueden empatar; el nombre desempata.
    const nextSortOrder = sql<number>`(
      select coalesce(max(${taskCategories.sortOrder}) + 1, 0)
      from ${taskCategories}
      where ${taskCategories.familyId} = ${familyId}
    )`;
    const [created] = await withUniqueCategoryName(() =>
      this.db
        .insert(taskCategories)
        .values({ ...category, familyId, sortOrder: nextSortOrder })
        .returning(categoryColumns),
    );
    return created!;
  }

  async updateCategory(
    familyId: string,
    categoryId: string,
    patch: CategoryPatch,
  ): Promise<CategoryRecord | null> {
    const [updated] = await withUniqueCategoryName(() =>
      this.db
        .update(taskCategories)
        .set(definedOnly(patch))
        .where(and(eq(taskCategories.id, categoryId), eq(taskCategories.familyId, familyId)))
        .returning(categoryColumns),
    );
    return updated ?? null;
  }

  reorderCategories(
    familyId: string,
    decide: (currentIds: string[]) => string[],
  ): Promise<CategoryRecord[]> {
    return this.db.transaction(async (tx) => {
      // Bloquea las categorías: un alta o una baja simultánea espera, o se ve antes de decidir.
      const current = await tx
        .select({ id: taskCategories.id })
        .from(taskCategories)
        .where(eq(taskCategories.familyId, familyId))
        .orderBy(asc(taskCategories.sortOrder), asc(taskCategories.name))
        .for('update');
      const order = decide(current.map(({ id }) => id));

      if (order.length > 0) {
        const position = sql.join(
          order.map((id, index) => sql`when ${id}::uuid then ${index}::smallint`),
          sql` `,
        );
        await tx
          .update(taskCategories)
          .set({ sortOrder: sql`case ${taskCategories.id} ${position} end` })
          // Solo las bloqueadas: una creada justo ahora conserva su sitio al final.
          .where(and(eq(taskCategories.familyId, familyId), inArray(taskCategories.id, order)));
      }
      return selectCategories(tx, familyId);
    });
  }

  removeCategory(familyId: string, categoryId: string): Promise<CategoryRemoval> {
    return this.db.transaction(async (tx) => {
      // Con la categoría bloqueada, una tarea que la toma a la vez espera (su clave foránea
      // necesita la fila) o ya está guardada y se cuenta aquí.
      const [category] = await tx
        .select({ id: taskCategories.id })
        .from(taskCategories)
        .where(and(eq(taskCategories.id, categoryId), eq(taskCategories.familyId, familyId)))
        .for('update');
      if (!category) return 'not_found';

      const [task] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.categoryId, categoryId))
        .limit(1);
      if (task) return 'has_tasks';

      await tx.delete(taskCategories).where(eq(taskCategories.id, categoryId));
      return 'removed';
    });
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

function selectCategories(db: DbExecutor, familyId: string): Promise<CategoryRecord[]> {
  return db
    .select(categoryColumns)
    .from(taskCategories)
    .where(eq(taskCategories.familyId, familyId))
    .orderBy(asc(taskCategories.sortOrder), asc(taskCategories.name));
}

/**
 * Traduce la violación de `tasks_family_name_lower_key` y la de la clave foránea de la categoría
 * (se quitó mientras tanto) a los errores del puerto.
 */
async function withUniqueName<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateTaskNameError();
    if (isForeignKeyViolation(error, 'tasks_category_id_task_categories_id_fk')) {
      throw new MissingCategoryError();
    }
    throw error;
  }
}

/** Traduce la violación de `task_categories_family_name_lower_key` al error del puerto. */
async function withUniqueCategoryName<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateCategoryNameError();
    throw error;
  }
}
