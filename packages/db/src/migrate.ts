/**
 * Aplica las migraciones pendientes. Se usa en desarrollo (`pnpm db:migrate`) y en producción
 * como paso de release: `node node_modules/@entre-todos/db/dist/migrate.js`.
 */
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './client.js';
import { loadWorkspaceEnv, requireEnv } from './env.js';

loadWorkspaceEnv();
const { db, close } = createDb(requireEnv('DATABASE_URL'), { max: 1 });

try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  console.log('✔ Migraciones aplicadas');
} finally {
  await close();
}
