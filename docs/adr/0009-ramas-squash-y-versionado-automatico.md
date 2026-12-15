# ADR 0009 · Ramas por historia, squash y versionado automático

- **Estado:** aceptada
- **Fecha:** 2026-12-15

## Contexto

Hasta ahora cada historia se integraba con un commit de merge que conservaba los commits de la rama, y los IDs de historia (`ET-<MÓDULO>-<NNNN>`) eran compartidos con el frontend. No había versiones: el frontend generaba sus tipos desde el `openapi.json` de `main`, sin saber contra qué estado de la API trabajaba.

## Decisión

- **Squash merge.** Cada PR deja un único commit en `main` con el título del PR. El historial queda lineal, cada commit pasó la CI y una historia se revierte con un solo `git revert`. Los commits intermedios siguen visibles en el PR.
- **El título del PR manda.** Conventional Commits con el ID de la historia al final (`feat(families): … [API-FAM-0005]`). Un workflow lo valida, igual que el nombre de la rama.
- **IDs por repositorio.** `API-<código>-<NNNN>` en este repo, correlativo global. El prefijo distingue las historias de cada repo sin un contador compartido.
- **release-please** calcula la versión SemVer a partir de esos títulos, mantiene el `CHANGELOG.md` y publica el tag `vX.Y.Z` con su GitHub Release. La API empieza en `0.x`.
- **El contrato viaja con el release.** `openapi.json` lleva la versión en `info.version` y se adjunta a cada GitHub Release.

## Consecuencias

- ✅ Cada versión publicada tiene su contrato exacto; el frontend puede fijarse a una.
- ✅ El CHANGELOG se escribe solo y en español.
- ⚠️ release-please necesita un token propio (`RELEASE_PLEASE_TOKEN`): con el `GITHUB_TOKEN` su PR no dispararía la CI.
- ⚠️ Con el repositorio privado en el plan gratuito, GitHub no aplica rulesets: la protección de `main` depende de los ajustes del repositorio y de la disciplina, hasta que sea público.
- ⚠️ La historia anterior a esta decisión queda con commits de merge e IDs `ET-*`; no se reescribe.
