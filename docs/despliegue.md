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

1. **Neon**: crear el proyecto (Postgres 16 o superior, región cercana a Railway). En el panel del proyecto, **Connect** → rol `neondb_owner` → desactivar **Connection pooling** (el host pierde `-pooler`) → copiar la cadena → `DATABASE_URL`.
   - **Quitar `&channel_binding=require`**: postgres.js manda al servidor los parámetros de la URL que no reconoce y Postgres lo rechaza. `sslmode=require` sí se queda.
   - `API_DATABASE_URL`: la misma URL con el usuario `entre_todos_app` y una contraseña generada con `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"` (sin caracteres que haya que escapar). **No crear ese usuario en el panel de Neon** (los roles del panel son administradores): lo crea la migración 0005 y el paso de migraciones le pone la contraseña.
2. **Redis Cloud**: crear una base de datos Essentials gratuita en la misma región. En su configuración, **Data eviction policy = `noeviction`** (BullMQ lo necesita: si Redis expulsa claves, se pierden jobs). Copiar el endpoint con usuario y contraseña → `REDIS_URL` (`redis://default:<contraseña>@<host>:<puerto>`). La contraseña se cambia en **Configuration → Edit → Security**.
3. **Railway**: crear un proyecto con dos servicios vacíos, `api` y `worker`, **sin conectar el repositorio** (si se conecta, cada push a `main` desplegaría sin release). En cada servicio:
   - **`api`**: _Pre-deploy command_ `node dist/infrastructure/database/migrate.js`; _Healthcheck path_ `/api/v1/health`; en **Networking → Public Networking**, generar el dominio público (`*.up.railway.app`, no el `*.railway.internal` de la red privada) con el puerto **8080**, el mismo que la variable `PORT`.
   - **`worker`**: _Start command_ `node dist/worker.js`; sin dominio público.
   - Variables: las de la tabla de abajo.
4. **GitHub**: en el repositorio, secreto `RAILWAY_TOKEN` con un _project token_ de Railway (entorno `production`), y variable `API_URL` con el dominio público de la API (`https://<api>.up.railway.app`). El token se crea en la configuración del **proyecto**, no del servicio ni del espacio de trabajo: `https://railway.com/project/<id-del-proyecto>/settings/tokens`.
5. **Primer despliegue**: el siguiente release lo hace solo. Para no esperar: `railway up --service api` y luego `railway up --service worker` desde una copia del tag.
6. **Vercel** (lo hace el frontend): reescribir `/api/:path*` a `https://<api>.up.railway.app/api/:path*`. Así el navegador ve la API en el mismo sitio que el frontend y la cookie del refresh token (`SameSite=Strict`) funciona. Con el reenvío hay un proxy más delante: `TRUST_PROXY=2`.

## Variables de entorno

| Variable                | `api` | `worker` | Valor                                                                                 |
| ----------------------- | :---: | :------: | ------------------------------------------------------------------------------------- |
| `DATABASE_URL`          |  ✓¹   |    ✓     | Dueño de Neon (conexión directa)                                                      |
| `API_DATABASE_URL`      |   ✓   |          | `entre_todos_app` con su contraseña                                                   |
| `REDIS_URL`             |   ✓   |    ✓     | Redis Cloud                                                                           |
| `JWT_SECRET`            |   ✓   |          | 48 bytes aleatorios en base64 (ver `.env.example`)                                    |
| `WEB_ORIGIN`            |   ✓   |          | Dominio de Vercel (separados por comas si hay varios)                                 |
| `TRUST_PROXY`           |   ✓   |          | `2` con el reenvío de Vercel; `1` si se llama directo a Railway                       |
| `GOOGLE_CLIENT_ID`      |   ✓   |          | Opcional: ID de cliente OAuth de Google (ver abajo); sin él, entrar con Google da 503 |
| `LOG_LEVEL`             |   ✓   |    ✓     | `info`                                                                                |
| `PORT`                  |   ✓   |          | `8080`, el puerto del dominio público                                                 |
| `CLOSE_PERIODS_CRON`    |       |    ✓     | Opcional (por defecto, cada hora a los 5 min)                                         |
| `SESSIONS_CLEANUP_CRON` |       |    ✓     | Opcional (por defecto, 03:30 UTC)                                                     |

`NODE_ENV=production` ya viene en la imagen. Si `PORT` no coincide con el puerto del dominio público, la API arranca pero no le llega tráfico ni pasa la comprobación de salud.

¹ Solo para el paso previo de migraciones, que corre con las variables del servicio.

### Cliente de Google (entrar con Google)

Lo crea una persona, una vez, en [Google Cloud Console](https://console.cloud.google.com/apis/credentials) (ADR 0011):

1. Crear un proyecto (o usar uno) y configurar la pantalla de consentimiento de OAuth: tipo «Externo», nombre de la app y correo de contacto. Solo pide `email`, `profile` y `openid`, que no requieren revisión de Google.
2. «Crear credenciales» → «ID de cliente de OAuth» → «Aplicación web».
3. «Orígenes de JavaScript autorizados»: el dominio de Vercel y `http://localhost:5173`. No hacen falta URIs de redirección.
4. Copiar el **ID de cliente** (`….apps.googleusercontent.com`; es público, no es un secreto) a `GOOGLE_CLIENT_ID` del servicio `api` y dárselo al frontend.

## Cada release

release-please publica el release y el workflow `Release` despliega con la CLI de Railway: primero la API (su paso previo aplica las migraciones; si falla, el despliegue no sigue y queda la versión anterior) y después el worker. Después espera a que `API_URL` responda con la versión del tag y la comprobación de salud en `ok` (hasta 10 minutos): `railway up --ci` termina al construir, no al arrancar. Sin el secreto `RAILWAY_TOKEN`, el job avisa y no hace nada.

Si un despliegue falla, Railway mantiene la versión anterior. El motivo está en el servicio `api` → **Deployments** → el último → _Pre-deploy logs_ y _Deploy logs_.

## Rotar secretos

Si una contraseña sale de su sitio (un chat, un log, una captura), se cambia:

- `neondb_owner`: Neon → **Roles** → _Reset password_ → `DATABASE_URL` en `api` y `worker`.
- `entre_todos_app`: generar otra y ponerla en `API_DATABASE_URL`. La contraseña vive en Postgres, no en la URL: solo cambia cuando corre el paso de migraciones con la URL nueva. Un _Redeploy_ puede no repetirlo, así que lo seguro es aplicarla a mano con `DATABASE_URL` y `API_DATABASE_URL` nuevas y `pnpm db:migrate` (si no, la API falla con `password authentication failed for user "entre_todos_app"`).
- `JWT_SECRET`: generar otro (cierra todas las sesiones).
- Redis: **Configuration → Edit → Security** → `REDIS_URL` en `api` y `worker`. Comprobarla antes con `docker run --rm redis:8-alpine redis-cli -u "<REDIS_URL>" ping` (→ `PONG`).

Después, _Redeploy_ de `api` y de `worker`.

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
