import { z } from 'zod';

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
