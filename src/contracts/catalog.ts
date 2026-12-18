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

const categoryNameSchema = z
  .string()
  .trim()
  .min(2, 'El nombre debe tener al menos 2 caracteres')
  .max(40, 'El nombre no puede pasar de 40 caracteres');
/** Un emoji o un texto corto. */
const categoryIconSchema = z
  .string()
  .trim()
  .min(1, 'Escribe un icono o envía null')
  .max(16, 'El icono no puede pasar de 16 caracteres')
  .nullable();

/** Categoría nueva, al final de la lista. El nombre no se repite (sin distinguir mayúsculas). */
export const createCategorySchema = z
  .object({
    name: categoryNameSchema,
    /** `null` = sin icono. */
    icon: categoryIconSchema.default(null),
  })
  .meta({ id: 'CreateCategoryBody' });
export type CreateCategoryInput = z.input<typeof createCategorySchema>;
export type CreateCategoryBody = z.output<typeof createCategorySchema>;

/** Renombrar o cambiar el icono: solo cambia lo que se envía. */
export const updateCategorySchema = z
  .object({
    name: categoryNameSchema.optional(),
    icon: categoryIconSchema.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Indica al menos un campo para cambiar',
  })
  .meta({ id: 'UpdateCategoryBody' });
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>;
export type UpdateCategoryBody = z.output<typeof updateCategorySchema>;

/** Nuevo orden: todas las categorías de la familia, cada una una vez, en el orden deseado. */
export const reorderCategoriesSchema = z
  .object({
    categoryIds: z
      .array(idSchema)
      .max(100, 'No puede haber más de 100 categorías')
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'Hay categorías repetidas',
      }),
  })
  .meta({ id: 'ReorderCategoriesBody' });
export type ReorderCategoriesBody = z.output<typeof reorderCategoriesSchema>;

export const categoryListSchema = z
  .object({
    /** En el orden en que se muestran. */
    categories: z.array(catalogCategorySchema),
  })
  .meta({ id: 'CategoryList' });
export type CategoryList = z.infer<typeof categoryListSchema>;
