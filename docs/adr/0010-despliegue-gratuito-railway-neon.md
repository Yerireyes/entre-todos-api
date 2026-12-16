# ADR 0010 · Despliegue gratuito: Railway, Neon y Redis Cloud

- **Estado:** aceptada
- **Fecha:** 2026-12-16

## Contexto

La app empieza con un par de familias y no tiene presupuesto. Necesita alojar la API, un worker que dispara jobs cada hora (cierre de periodos) y cada día (limpieza de sesiones), PostgreSQL con Row-Level Security (ADR 0006) y Redis para BullMQ. El frontend se despliega en Vercel.

Opciones revisadas en diciembre de 2026:

- **Northflank (Sandbox)**: servicios siempre encendidos y una base de datos gratis, pero pide tarjeta.
- **Fly.io**: crédito mensual con tarjeta; la máquina más barata se queda corta en memoria.
- **Render**: el worker no tiene plan gratuito.
- **Koyeb**: ya no tiene plan gratuito de cómputo.
- **Oracle Cloud Always Free**: una máquina virtual gratis, pero hay que administrarla.
- **Railway (Free)**: 5 $ de crédito al mes, sin tarjeta, hasta 3 servicios; los servicios se duermen sin tráfico saliente. Sus bases de datos gestionadas no entran en el plan gratuito.
- **Postgres**: Neon (1 GB, se suspende solo, permite crear roles) frente a Supabase (pausa el proyecto tras una semana sin uso; conexión directa solo por IPv6).
- **Redis**: Redis Cloud (30 MB, sin límite de comandos) frente a Upstash (500 000 comandos al mes, que un worker de BullMQ esperando jobs puede gastar).

## Decisión

- API y worker en **Railway Free**: dos servicios con la misma imagen (ADR 0004). La espera al despertar la API es aceptable en esta fase. El worker se mantiene despierto porque espera jobs de Redis.
- PostgreSQL en **Neon**, conexión directa. Redis en **Redis Cloud** con `noeviction`.
- La API se conecta con su propio usuario, `entre_todos_app`, y no con el dueño de las tablas: el dueño de Neon tiene `BYPASSRLS` y, con él, RLS no protegería nada. La API comprueba al arrancar que su usuario no se salta RLS. `asSystem` cambia a un rol de sistema con su propia política, sin depender del dueño.
- Producción solo cambia con un release: los servicios de Railway no están conectados al repositorio y el workflow de release despliega con la CLI.
- El frontend reenvía `/api/*` a Railway desde Vercel para que la cookie del refresh token siga siendo `SameSite=Strict`.

Detalle operativo en `docs/despliegue.md`.

## Consecuencias

- ✅ Coste cero y sin tarjeta, con la misma arquitectura que en local (API + worker + Postgres + Redis).
- ✅ RLS protege también en producción, aunque el proveedor dé un dueño con `BYPASSRLS`.
- ✅ El pool cierra las conexiones sin uso: Neon se suspende entre peticiones y no agota sus horas de cómputo.
- ⚠️ Primera petición lenta tras un rato sin uso (Railway despierta la API y Neon reanuda Postgres).
- ⚠️ El crédito de 5 $ es justo: hay que vigilar el consumo. Si se queda corto o crece el número de familias, pasar a Railway Hobby o a Northflank sin cambiar el código.
- ⚠️ La configuración de Railway vive en su panel (su configuración en archivo está obsoleta): está documentada en `docs/despliegue.md`.
