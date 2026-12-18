# ADR 0011 · Login con Google: ID token y enlace por correo

- **Estado:** aceptada
- **Fecha:** 2026-12-17

## Contexto

Registrarse con contraseña es una barrera para una app familiar, y casi todos los usuarios tienen cuenta de Google. La tabla `oauth_accounts` y `users.password_hash` opcional ya estaban previstos (ADR 0008).

Hay que decidir dos cosas: cómo se autentica la app frente a Google y qué pasa cuando ya existe una cuenta con contraseña con el mismo correo. Hoy **ningún correo está verificado**: cualquiera puede registrar una cuenta con el correo de otra persona.

## Decisión

- **Flujo con ID token** (Google Identity Services): el frontend muestra el botón de Google, recibe un ID token (JWT firmado por Google) y lo envía a `POST /auth/google`. La API lo comprueba sin llamar a Google en cada login:
  - firma RS256 con las claves públicas de Google (`jose`, que las cachea);
  - emisor `accounts.google.com`;
  - destinatario: nuestro `GOOGLE_CLIENT_ID` (admite varios separados por comas: web y, más adelante, móvil);
  - vigencia, y `email_verified: true`.
- La sesión que se abre es la misma que la del login con contraseña (ADR 0008). Los tokens rechazados cuentan en el límite de fallos por IP del login.
- **Qué cuenta se usa** (`planGoogleSignIn`, en `src/domain/auth.ts`):
  1. Si la cuenta de Google (`sub`) ya está enlazada, se entra en esa cuenta, aunque haya cambiado su correo en Google.
  2. Si hay una cuenta con su correo, se **enlaza**. El correo queda verificado y, si la cuenta tenía contraseña, **se borra y se cierran sus sesiones**.
  3. Si no hay ninguna, se crea sin contraseña, con el correo verificado.
- Sin `GOOGLE_CLIENT_ID`, la ruta responde `503 google_login_unavailable`.

## Por qué se borra la contraseña

Si se enlazara sin más, quien hubiera registrado antes una cuenta con el correo de otra persona conservaría la contraseña y entraría en la cuenta de la víctima en cuanto esta use Google (pre-secuestro de cuenta). Google demuestra que el correo es de quien entra con él, así que se le da la cuenta y se le quita la llave a cualquier otro.

Se descartaron:

- **Rechazar con 409** hasta que exista la verificación de correo: igual de seguro, pero obliga a seguir con la contraseña a quien se registró así.
- **Enlazar sin más**: cómodo, pero deja abierto el pre-secuestro.

## Consecuencias

- ✅ Entrar con Google no necesita secreto de cliente ni redirecciones, y sirve igual para la futura app móvil.
- ✅ Una cuenta no puede quedar con una contraseña que su dueño no puso.
- ⚠️ Quien se registró con contraseña y entra una vez con Google ya no puede entrar con su contraseña (el frontend debe avisarlo antes). Cuando exista «recuperar contraseña», podrá volver a ponerse una.
- ⚠️ Una cuenta creada con Google no puede registrarse otra vez con contraseña con el mismo correo (`409`, como hoy).
- ⚠️ Si Google no responde al descargar sus claves, la petición falla (500) y se registra en el log; las claves se cachean, así que solo afecta cuando hay que renovarlas.
- Pendiente: desenlazar Google y elegir una contraseña desde los ajustes de la cuenta.
