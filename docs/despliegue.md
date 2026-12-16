# Despliegue

Producción vive en tres servicios gestionados, todos en su plan gratuito (ADR 0010):

| Pieza                | Dónde                                  | Notas                                                          |
| -------------------- | -------------------------------------- | -------------------------------------------------------------- |
| API (`dist/main.js`) | Railway, servicio `api`                | Se duerme sin tráfico; la primera petición tarda unos segundos |
| Worker               | Railway, servicio `worker`             | Misma imagen, otro comando; se mantiene despierto con la cola  |
| PostgreSQL           | Neon                                   | Se suspende tras 5 min sin conexiones                          |
| Redis                | Redis Cloud (Essentials, 30 MB)        | BullMQ y límite de intentos                                    |
| Frontend             | Vercel (repositorio `entre-todos-web`) | Reenvía `/api/*` a la API                                      |

Conviene que las tres estén en la misma región (p. ej. Virginia: Railway `us-east`, Neon y Redis Cloud en AWS `us-east-1`): cada petición autenticada es una transacción y la latencia hasta Postgres se nota.

## Usuarios de la base de datos

- **Dueño** (el que da Neon, p. ej. `neondb_owner`): `DATABASE_URL`. Lo usan las migraciones y el worker. En Neon tiene `BYPASSRLS`, así que la API **nunca** se conecta con él.
- **`entre_todos_app`**: `API_DATABASE_URL`. Lo crea la migración 0005; el paso de migraciones le pone LOGIN y la contraseña que lleve esa URL. Las políticas de Row-Level Security se le aplican, y la API no arranca si su usuario se salta RLS (ADR 0006).

Usar la conexión **directa** de Neon (el host sin `-pooler`): sobran conexiones para este tamaño y no depende de las limitaciones de PgBouncer.

## Puesta en marcha (una vez)

1. **Neon**: crear el proyecto (Postgres 18, región cercana a Railway). Copiar la cadena de conexión directa del dueño → `DATABASE_URL`. Generar una contraseña larga para la API y armar `API_DATABASE_URL` con el mismo host y base de datos: `postgres://entre_todos_app:<contraseña>@<host>/<base>?sslmode=require`.
2. **Redis Cloud**: crear una base de datos Essentials gratuita en la misma región. En su configuración, **Data eviction policy = `noeviction`** (BullMQ lo necesita: si Redis expulsa claves, se pierden jobs). Copiar el endpoint con usuario y contraseña → `REDIS_URL`.
3. **Railway**: crear un proyecto con dos servicios vacíos, `api` y `worker`, **sin conectar el repositorio** (si se conecta, cada push a `main` desplegaría sin release). En cada servicio:
   - **`api`**: _Pre-deploy command_ `node dist/infrastructure/database/migrate.js`; _Healthcheck path_ `/api/v1/health`; generar el dominio público (`*.up.railway.app`).
   - **`worker`**: _Start command_ `node dist/worker.js`; sin dominio público.
   - Variables: las de la tabla de abajo.
4. **GitHub**: en el repositorio, secreto `RAILWAY_TOKEN` con un _project token_ de Railway (entorno `production`).
5. **Primer despliegue**: el siguiente release lo hace solo. Para no esperar: `railway up --service api` y luego `railway up --service worker` desde una copia del tag.
6. **Vercel** (lo hace el frontend): reescribir `/api/:path*` a `https://<api>.up.railway.app/api/:path*`. Así el navegador ve la API en el mismo sitio que el frontend y la cookie del refresh token (`SameSite=Strict`) funciona. Con el reenvío hay un proxy más delante: `TRUST_PROXY=2`.

## Variables de entorno

| Variable                | `api` | `worker` | Valor                                                           |
| ----------------------- | :---: | :------: | --------------------------------------------------------------- |
| `DATABASE_URL`          |  ✓¹   |    ✓     | Dueño de Neon (conexión directa)                                |
| `API_DATABASE_URL`      |   ✓   |          | `entre_todos_app` con su contraseña                             |
| `REDIS_URL`             |   ✓   |    ✓     | Redis Cloud                                                     |
| `JWT_SECRET`            |   ✓   |          | 48 bytes aleatorios en base64 (ver `.env.example`)              |
| `WEB_ORIGIN`            |   ✓   |          | Dominio de Vercel (separados por comas si hay varios)           |
| `TRUST_PROXY`           |   ✓   |          | `2` con el reenvío de Vercel; `1` si se llama directo a Railway |
| `LOG_LEVEL`             |   ✓   |    ✓     | `info`                                                          |
| `CLOSE_PERIODS_CRON`    |       |    ✓     | Opcional (por defecto, cada hora a los 5 min)                   |
| `SESSIONS_CLEANUP_CRON` |       |    ✓     | Opcional (por defecto, 03:30 UTC)                               |

`NODE_ENV=production` ya viene en la imagen y `PORT` lo pone Railway.

¹ Solo para el paso previo de migraciones, que corre con las variables del servicio.

## Cada release

release-please publica el release y el workflow `Release` despliega con la CLI de Railway: primero la API (su paso previo aplica las migraciones; si falla, el despliegue no sigue y queda la versión anterior) y después el worker. Sin el secreto `RAILWAY_TOKEN`, el job avisa y no hace nada.

## Consumo en el plan gratuito

- **Railway** (5 $/mes de crédito): se paga por minuto despierto. La API duerme cuando no hay tráfico; el worker no, porque espera jobs de Redis, y es lo que más gasta. Revisar el consumo en _Usage_ las primeras semanas.
- **Neon** (100 horas de cómputo al mes): el pool cierra las conexiones sin uso a los 30 s, así que Postgres se suspende entre petición y petición y entre cierres de periodo (uno por hora).
- **Redis Cloud** (30 MB, 30 conexiones): sobra para un puñado de familias.

## Comprobar después de desplegar

- `GET /api/v1/health` responde `ok` con la base de datos y Redis.
- En los logs de la API no hay errores al arrancar (si `API_DATABASE_URL` apuntara al dueño, la API se niega a arrancar).
- En los logs del worker aparecen «Cierre de periodos programado» y «Limpieza de sesiones vencidas programada».
- Con el usuario de la API, una consulta sin contexto no ve familias:
  `psql "$API_DATABASE_URL" -c "select count(*) from families"` → `0`.
