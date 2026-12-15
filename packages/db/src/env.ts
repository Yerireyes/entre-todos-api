import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Carga el `.env` de la raíz del monorepo (la carpeta con pnpm-workspace.yaml), si existe.
 * Las variables ya definidas en el entorno tienen prioridad. En producción no hay `.env`
 * y no hace nada.
 */
export function loadWorkspaceEnv(from: string = process.cwd()): void {
  let dir = from;
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      const file = join(dir, '.env');
      if (existsSync(file)) process.loadEnvFile(file);
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name} (revisa tu .env)`);
  return value;
}
