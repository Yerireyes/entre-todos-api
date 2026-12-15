import {
  DEFAULT_CATEGORIES,
  DEFAULT_PENALTIES,
  DEFAULT_PENALTY_RULES,
  DEFAULT_TASKS,
} from '../../domain/index.js';
import type { DbExecutor } from './client.js';
import { penalties, penaltyRules, taskCategories, tasks } from './schema.js';

/**
 * Copia el catálogo base (categorías, tareas, penitencias y regla por defecto) a una familia.
 * Llamar dentro de la misma transacción que crea la familia.
 */
export async function insertDefaultCatalog(db: DbExecutor, familyId: string): Promise<void> {
  const categories = await db
    .insert(taskCategories)
    .values(
      DEFAULT_CATEGORIES.map((category, sortOrder) => ({
        familyId,
        name: category.name,
        icon: category.icon,
        sortOrder,
      })),
    )
    .returning({ id: taskCategories.id, name: taskCategories.name });

  const categoryIdByKey = new Map(
    DEFAULT_CATEGORIES.map((category) => [
      category.key,
      categories.find((row) => row.name === category.name)?.id ?? null,
    ]),
  );

  await db.insert(tasks).values(
    DEFAULT_TASKS.map((task) => ({
      familyId,
      categoryId: categoryIdByKey.get(task.categoryKey) ?? null,
      name: task.name,
      points: task.points,
      estimatedMinutes: task.estimatedMinutes,
      isDefault: true,
    })),
  );

  await db
    .insert(penalties)
    .values(DEFAULT_PENALTIES.map((penalty) => ({ familyId, ...penalty, isDefault: true })));

  await db
    .insert(penaltyRules)
    .values(DEFAULT_PENALTY_RULES.map((rule) => ({ familyId, ...rule })));
}
