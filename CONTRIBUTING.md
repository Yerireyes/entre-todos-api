# Cómo contribuir

Cada cambio va en una rama por historia, entra a `main` con un PR fusionado con **squash** y su título en formato [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) decide la siguiente versión ([ADR 0009](docs/adr/0009-ramas-squash-y-versionado-automatico.md)).

1. Se crea la rama de la historia desde `main` actualizado.
2. Se hacen commits pequeños con formato Conventional Commits.
3. Se abre un PR cuyo título también sigue Conventional Commits y termina con el ID de la historia.
4. La CI valida lint, tipos, tests, contrato, migraciones, imagen Docker, nombre de rama y título del PR.
5. Con la CI en verde y la aprobación del dueño, el PR se fusiona con squash: queda un solo commit en `main`.
6. release-please acumula esos commits en un PR de release con la versión siguiente y el `CHANGELOG.md`.
7. Al fusionar el PR de release se crean el tag `vX.Y.Z` y el GitHub Release, con `openapi.json` adjunto.

## Ramas

```
<tipo>/<módulo>/api-<código de módulo>-<NNNN>
```

Ejemplos: `feat/families/api-fam-0005`, `fix/auth/api-aut-0006`, `chore/infra/api-inf-0004`.

| Parte              | Valores                                                     | Regla                                            |
| ------------------ | ----------------------------------------------------------- | ------------------------------------------------ |
| `tipo`             | `feat`, `fix`, `chore`, `refactor`                          | El mismo tipo que llevará el título del PR       |
| `módulo`           | `infra`, `auth`, `families`, `catalog`, `periods`, `deploy` | Área del código que toca                         |
| `código de módulo` | `inf`, `aut`, `fam`, `cat`, `per`, `dep`                    | Tres letras fijas por módulo                     |
| `NNNN`             | `0004`, `0005`…                                             | Correlativo **global en el repo**, no por módulo |

- El ID de la historia es la rama en mayúsculas, sin tipo ni módulo: `API-FAM-0005`.
- Los `fix` y `refactor` no planificados también toman número.
- `branch-name.yml` rechaza el PR si la rama no cumple `^(feat|fix|chore|refactor)/[a-z0-9-]+/api-[a-z]{3}-[0-9]{4}$`.
- La rama se borra al fusionar (`gh pr merge N --squash --delete-branch`) y después también la copia local.

Las historias anteriores a esta convención usaban IDs `ET-<MÓDULO>-<NNNN>` compartidos con el frontend (`ET-INF-0001` a `ET-INF-0003`, `ET-AUT-0001` y `ET-AUT-0002` en este repo). La numeración sigue después del número más alto ya usado (0003): la primera historia con el formato nuevo es `API-INF-0004`.

## Commits

```
<tipo>(<módulo>): <descripción en minúscula, sin punto final>
```

Ejemplos: `feat(families): crear una familia con su primer miembro`, `fix(auth): rechazar tokens caducados`.

| Tipo                             | Cuándo                                      | Efecto en la versión                  | En el CHANGELOG              |
| -------------------------------- | ------------------------------------------- | ------------------------------------- | ---------------------------- |
| `feat`                           | Funcionalidad nueva                         | _minor_ (antes de 1.0: 0.1.0 → 0.2.0) | Sí, «Nuevas funcionalidades» |
| `fix`                            | Corrección de un error                      | _patch_: 0.1.0 → 0.1.1                | Sí, «Correcciones»           |
| `perf`                           | Mejora de rendimiento                       | _patch_                               | Sí, «Rendimiento»            |
| `refactor`                       | Cambio interno sin cambio de comportamiento | Ninguno                               | No                           |
| `chore`                          | CI, tests, dependencias, configuración      | Ninguno                               | No                           |
| `docs`                           | Solo documentación                          | Ninguno                               | No                           |
| `feat!` o pie `BREAKING CHANGE:` | Cambio incompatible del contrato            | _major_ (antes de 1.0: _minor_)       | Sí, destacado                |

- Commits pequeños y atómicos: cada uno compila y pasa los tests.
- Los tests van en el mismo commit que el código que prueban.
- Nunca se commitean `.env`, claves ni contraseñas literales (también en tests: se generan con `randomUUID()`).

## Pull requests

Título: `<tipo>(<módulo>): <descripción> [API-XXX-NNNN]`, por ejemplo `feat(families): crear una familia [API-FAM-0005]`. Debe **empezar** por el tipo: con squash se convierte en el commit que lee release-please. `pr-title.yml` lo valida.

El cuerpo sigue la plantilla: qué se hizo, criterios de aceptación, cómo probarlo y cambios de contrato.

Si el PR cambia `openapi.json` (`pnpm openapi:export`), el frontend necesita después su propio PR para regenerar los tipos; este se fusiona primero.

## Versionado

Las versiones siguen [SemVer](https://semver.org/lang/es/) y las calcula [release-please](https://github.com/googleapis/release-please); nadie escribe el número a mano. La API empieza en `0.1.0` y sigue en `0.x` hasta que el contrato sea estable. El primer release lo fija `initial-version`: sin él, release-please ignora el manifest cuando aún no hay ningún release y publica `1.0.0`.

| Archivo                         | Qué contiene                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| `release-please-config.json`    | Versión inicial, tags `vX.Y.Z`, título del PR de release, secciones del CHANGELOG y `extra-files` |
| `.release-please-manifest.json` | Versión publicada actual                                                                          |
| `.github/workflows/release.yml` | Ejecuta release-please con el secreto `RELEASE_PLEASE_TOKEN` y adjunta el contrato                |

`openapi.json` repite la versión en `info.version`, por eso está en `extra-files`. La CI compara el contrato por contenido (`pnpm openapi:check`), no texto contra texto, porque release-please reescribe el JSON.
