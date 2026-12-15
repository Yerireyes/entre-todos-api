import { readFileSync } from 'node:fs';

/**
 * Versión publicada de la API, la de package.json. No se escribe a mano: release-please la
 * sube en cada release (y también la de openapi.json, declarado en `extra-files`).
 *
 * La ruta es la misma desde src/config (tsx, tests) y desde dist/config (build e imagen Docker).
 */
export const APP_VERSION: string = (
  JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;
