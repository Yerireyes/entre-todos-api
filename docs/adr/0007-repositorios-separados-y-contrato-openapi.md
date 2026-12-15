# ADR 0007 · Frontend y backend en repositorios separados, con contrato OpenAPI

- **Estado:** aceptada (reemplaza a [ADR 0005](0005-monorepo-typescript.md))
- **Fecha:** 2026-12-14

## Contexto

El proyecto empezó como monorepo (API, web y paquetes compartidos). Al crecer con más clientes (web, móvil), cada uno tiene su propio ciclo de vida: despliegue, versionado, CI y quién lo mantiene. Tener todo en un mismo repositorio acopla esos ciclos.

## Decisión

- Dos repositorios:
  - **`entre-todos-api`** (este): API HTTP, worker, dominio, contratos y base de datos. Es un único proyecto NestJS, sin workspaces.
  - **`entre-todos-web`**: la PWA. Más adelante, **`entre-todos-mobile`** (Expo).
- **El contrato es la especificación OpenAPI**, no código compartido:
  1. La API define sus esquemas con Zod en `src/contracts` y los usa para validar y documentar (`standardSchema`).
  2. `pnpm openapi:export` escribe `openapi.json`, sin levantar servidor ni conectarse a la base de datos (modo `preview` de NestJS). La CI falla si el archivo no está al día.
  3. Cada cliente genera sus tipos desde ese archivo (`openapi-typescript`) y llama a la API con un cliente tipado (`openapi-fetch`).
- La lógica de negocio vive solo en el backend. Los clientes no la duplican: lo que necesiten mostrar (p. ej. el catálogo base) lo piden a la API.
- Los cambios que rompen el contrato se publican como una nueva versión de la API (`/api/v2`) en lugar de romper `/api/v1`.

## Consecuencias

- ✅ Cada repositorio tiene su CI, su despliegue y su historial; un cambio de estilos no reconstruye la API.
- ✅ El contrato es independiente del lenguaje: sirve igual para web, móvil o un cliente de terceros.
- ✅ El versionado por URI permite mantener clientes móviles antiguos mientras se publican cambios.
- ⚠️ Un cambio que toca API y web requiere dos PRs: primero la API (con `openapi.json` actualizado) y después el cliente.
- ⚠️ Las validaciones de formularios del frontend se escriben allí (o se generan desde OpenAPI); la validación autoritativa es siempre la de la API.
