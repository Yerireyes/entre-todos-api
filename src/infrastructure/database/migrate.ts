/**
 * Aplica las migraciones pendientes. Se usa en desarrollo (`pnpm db:migrate`) y en producción
 * como paso previo al despliegue: `node dist/infrastructure/database/migrate.js`.
 *
 * Si está `API_DATABASE_URL`, además deja listo el usuario de la API (`entre_todos_app`) con la
 * contraseña de esa URL: así la contraseña solo vive en las variables de entorno.
 *
 * Las migraciones están en <raíz>/drizzle: tres niveles arriba tanto desde src/ como desde dist/.
 */
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { API_DB_ROLE, createDb } from './client.js';
import { loadDotEnv, requireEnv } from '../../config/load-env.js';

loadDotEnv();
const { db, close } = createDb(requireEnv('DATABASE_URL'), { max: 1 });

try {
  const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));
  await migrate(db, { migrationsFolder });
  console.log('✔ Migraciones aplicadas');

  const apiUrl = process.env.API_DATABASE_URL;
  if (apiUrl) {
    const { username, password } = new URL(apiUrl);
    if (decodeURIComponent(username) !== API_DB_ROLE) {
      throw new Error(`API_DATABASE_URL debe conectarse como ${API_DB_ROLE}, no como ${username}`);
    }
    if (!password) throw new Error('API_DATABASE_URL no tiene contraseña');
    // ALTER ROLE no admite parámetros: format(%L) escapa la contraseña como literal.
    const [statement] = await db.execute<{ sql: string }>(
      sql`select format('alter role %I with login password %L', ${API_DB_ROLE}::text, ${decodeURIComponent(password)}::text) as sql`,
    );
    await db.execute(sql.raw(statement!.sql));
    console.log(`✔ Usuario ${API_DB_ROLE} listo para la API`);
  }
} finally {
  await close();
}
