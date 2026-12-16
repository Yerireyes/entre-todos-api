import { z } from 'zod';

/** Variables de entorno validadas al arrancar: si falta algo, el proceso no inicia. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  CLOSE_PERIODS_CRON: z.string().default('5 * * * *'),
  SESSIONS_CLEANUP_CRON: z.string().default('30 3 * * *'),
});

export type Env = z.infer<typeof envSchema>;

/** Token de inyección para la configuración. */
export const ENV = Symbol('ENV');

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Variables de entorno inválidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
