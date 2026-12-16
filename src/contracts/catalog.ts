import { z } from 'zod';
import { idSchema } from './common.js';
import { catalogTaskSchema } from './tasks.js';

export const defaultCatalogResponseSchema = z.object({
  categories: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      icon: z.string(),
      tasks: z.array(
        z.object({
          name: z.string(),
          points: z.int(),
          estimatedMinutes: z.int(),
        }),
      ),
    }),
  ),
  penalties: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
    }),
  ),
});
export type DefaultCatalogResponse = z.infer<typeof defaultCatalogResponseSchema>;

export const catalogCategorySchema = z
  .object({
    id: idSchema,
    name: z.string(),
    icon: z.string().nullable(),
  })
  .meta({ id: 'CatalogCategory' });
export type CatalogCategory = z.infer<typeof catalogCategorySchema>;

/**
 * Catálogo de una familia. Las tareas van en una lista plana (se agrupan por `categoryId`,
 * que puede ser `null`): así una tarea editada se reemplaza por su `id`.
 */
export const familyCatalogSchema = z
  .object({
    /** El miembro de la sesión puede crear y editar tareas: admin, o adulto si la familia lo permite. */
    canManage: z.boolean(),
    /** En el orden en que se muestran. */
    categories: z.array(catalogCategorySchema),
    /** De menos a más puntos y, a igualdad, por nombre. Las inactivas solo si `canManage`. */
    tasks: z.array(catalogTaskSchema),
  })
  .meta({ id: 'FamilyCatalog' });
export type FamilyCatalog = z.infer<typeof familyCatalogSchema>;
