# ADR 0008 · Autenticación: access token corto + refresh token rotativo en cookie

- **Estado:** aceptada
- **Fecha:** 2026-12-14

## Contexto

La API la consumen una PWA (otro dominio en producción) y, más adelante, una app móvil. Se necesita una sesión larga (no pedir la contraseña cada día) sin que un robo de token dé acceso indefinido, y sin consultar la base de datos en cada petición.

## Decisión

- **Contraseñas:** argon2id con los parámetros mínimos de OWASP (19 MiB, 2 pasadas), usando `crypto.argon2` de Node 24: sin dependencias nativas que compilar. Se guarda en formato PHC, que lleva sus parámetros; así se pueden endurecer sin invalidar los hashes existentes.
- **Access token:** JWT HS256 de **15 minutos** (`jose`), con `sub` = usuario y `sid` = sesión. Se verifica sin ir a la BD. Viaja en `Authorization: Bearer` y el cliente web lo guarda **solo en memoria**.
- **Refresh token:** 256 bits aleatorios, opaco. En la BD solo se guarda su SHA-256 (tabla `sessions`). Dura **30 días** y viaja en la cookie `et_refresh`: `HttpOnly`, `SameSite=Strict`, `Secure` en producción y `Path=/api/v1/auth`.
- **Rotación:** cada `POST /auth/refresh` revoca el token usado y entrega uno nuevo, de forma atómica (`UPDATE … WHERE revoked_at IS NULL`).
- **Detección de reutilización** (RFC 9700 §4.14.2): si un token ya rotado vuelve a aparecer, alguien más lo tiene y se revocan **todas** las sesiones del usuario.
  - Excepción: durante los **10 s** siguientes a la rotación se trata como una carrera entre pestañas y se responde `409`. El cliente reintenta con la cookie nueva.
  - La regla es una función pura y probada: `classifyRefreshAttempt`, en `src/domain/auth.ts`.
- **Protección por defecto:** un guard global exige el access token en toda la API. Las rutas abiertas se marcan con `@Public()`; si una ruta nueva se olvida de declararlo, queda cerrada.
- **Enumeración de cuentas:** el login responde el mismo error y tarda lo mismo (hash de relleno) exista o no el correo. El registro sí indica que el correo ya existe (`409`): es lo esperable para quien se registra.

## Consecuencias

- ✅ Un XSS no puede llevarse la sesión larga: la cookie no se lee desde JavaScript, y el access token robado caduca en minutos.
- ✅ Un refresh token robado y usado se detecta y corta todas las sesiones.
- ✅ La fuerza bruta se frena: 5 logins fallidos por correo e IP o 50 por IP en 15 minutos, y 10 registros por IP y hora, responden 429 con `Retry-After` (contadores en Redis; si Redis cae, se deja pasar).
- ✅ La tabla `sessions` no crece sin fin: el worker borra cada día las sesiones vencidas hace más de 30 días. Se conservan ese tiempo porque, mientras existen, reutilizar un token ya rotado se sigue detectando.
- ✅ No hay consulta a la BD por petición; escala horizontalmente con solo compartir `JWT_SECRET`.
- ⚠️ Un logout no invalida el access token ya emitido: sigue sirviendo hasta que vence (como máximo 15 minutos).
- ⚠️ La cookie `SameSite=Strict` exige que web y API compartan sitio (`app.dominio` y `api.dominio`). En desarrollo, el proxy de Vite lo resuelve.
- ⚠️ La app móvil no usa cookies. Cuando llegue, recibirá el refresh token en el cuerpo y lo guardará en el almacenamiento seguro del sistema; se añadirá sin cambiar este flujo.
- Pendiente:
  - Verificar el correo y recuperar la contraseña (requiere envío de correos).
  - ~~Login con Google~~: hecho, ver ADR 0011.
