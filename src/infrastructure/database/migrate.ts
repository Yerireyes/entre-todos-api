/**
 * Aplica las migraciones pendientes. Se usa en desarrollo (`pnpm db:migrate`) y en producción
 * como paso de release: `node dist/infrastructure/database/migrate.js`.
 *
 * Las migraciones están en <raíz>/drizzle: tres niveles arriba tanto desde src/ como desde dist/.
 */
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb } from './client.js';
import { loadDotEnv, requireEnv } from '../../config/load-env.js';

loadDotEnv();
const { db, close } = createDb(requireEnv('DATABASE_URL'), { max: 1 });

try {
  const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));
  await migrate(db, { migrationsFolder });
  console.log('✔ Migraciones aplicadas');
} finally {
  await close();
}
