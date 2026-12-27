# App Android: guía de la fase A0

Esta página es el manual de la fase **A0** del plan de alertas (F8, decisión 64). Es la única
fase que **no** se puede hacer desde este repositorio: necesita un teléfono Android real, una
cuenta de Google Play y un par de claves que no existen todavía. El código que A0 ejercita ya
está escrito y probado; lo que falta es generar las claves, empaquetar la app y comprobar en un
teléfono que la notificación llega.

## Qué es A0 y por qué va primero

El plan entero depende de una suposición que todavía no hemos verificado: **que una notificación
enviada desde nuestro servidor llega al teléfono cuando la app está cerrada**.

En una app Android normal eso lo garantiza Firebase Cloud Messaging con código nativo. Nuestra app
no es nativa: es una *Trusted Web Activity* (TWA), es decir, el sitio web corriendo dentro de un
Chrome sin barra de direcciones. En una TWA, quien recibe y muestra la notificación es **Chrome**,
que luego se la "presta" a nuestra app a través de un mecanismo llamado *delegación de
notificaciones*. Ese mecanismo existe y Google lo documenta, pero depende de la versión de Chrome,
de los permisos de Android 13+ y de que la verificación de dominio esté bien hecha.

Si la delegación no funciona, toda la fase A2 (la interfaz de reglas) habría sido trabajo tirado:
habría que cambiar de TWA a Capacitor con FCM. Por eso A0 es una **puerta dura** y va antes que
nada, y por eso el motor de alertas (A1) se escribió sin depender del transporte: si hay que
cambiar de TWA a FCM, A1 no cambia ni una línea.

## Lo que ya está hecho (no tienes que tocarlo)

El commit de A0 (`aac41cf`) dejó funcionando y verificado contra un servidor de desarrollo:

- `public/sw.js` — el *service worker*, el trozo de código que Chrome deja corriendo en segundo
  plano y que recibe la notificación. Solo escucha `push` y `notificationclick`; **no** intercepta
  peticiones de red a propósito, porque una política de caché mal puesta rompería las peticiones
  por rango con las que OpenLayers lee los COG desde R2.
- `POST /api/alerts/subscribe` y su `DELETE` — guardan y borran el dispositivo.
- `GET /api/alerts/config` — le dice al navegador la clave pública. **Si no hay claves
  configuradas devuelve `enabled: false`**, nunca una clave por defecto.
- `POST /api/admin/alerts/test` — dispara una notificación de prueba, detrás de la sesión de
  administración que ya existía.
- `GET /.well-known/assetlinks.json` — el fichero que Android lee para verificar que la app y el
  dominio son de la misma persona. Sin configurar devuelve una lista vacía, no un 404.

Todo eso ya se probó end-to-end en local: suscribir, re-suscribir sin duplicar, cuerpo inválido
rechazado con 400, sesión de administración obligatoria, y borrado del dispositivo cuando el
servicio de push responde 404 o 410.

## El camino completo, de un vistazo

Cinco pasos. Los tres primeros son de servidor y los puedes hacer hoy; los dos últimos necesitan
el teléfono.

| Paso | Qué haces | Dónde |
| --- | --- | --- |
| 1 | Generar el par de claves VAPID y meterlas como secretos del Swarm | Terminal + Swarm |
| 2 | Desplegar y comprobar que `/api/alerts/config` responde `enabled: true` | Navegador |
| 3 | Suscribirte desde Chrome de escritorio y recibir una notificación de prueba | Navegador |
| 4 | Empaquetar la app con Bubblewrap y poner su huella en `assetlinks.json` | Terminal |
| 5 | Instalar el APK en un teléfono y comprobar la puerta A0 | Teléfono |

El paso 3 ya demuestra que el motor y el transporte funcionan. Los pasos 4 y 5 son los que
responden la pregunta que de verdad importa: si la delegación de Chrome a la TWA funciona.

---

## Paso 1 — Las claves VAPID

VAPID es el esquema con el que un servidor se identifica ante el servicio de push de un navegador
(el de Google para Chrome, el de Mozilla para Firefox). Son **dos claves que van juntas**: la
pública la recibe el navegador y viaja a todas partes; la privada firma cada envío y **no sale
nunca del servidor**.

Se generan una sola vez, con un comando:

```bash
pnpm exec web-push generate-vapid-keys
```

Sale algo así:

```
=======================================
Public Key:
BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkFbx9iI7W3QkwW_5eDcpM-8Gy2u8Hc3rS...

Private Key:
UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls
=======================================
```

!!! danger "La clave privada es un secreto de verdad"
    Cualquiera que tenga la clave privada puede mandar notificaciones a todos los dispositivos
    suscritos a este dominio, con el nombre y el icono de LAMULA. No va a un fichero del
    repositorio, no va a un `.env` commiteado, no va por chat. Va a un secreto del Swarm, igual
    que la contraseña de administración y las credenciales de Postgres. Si alguna vez se filtra,
    se generan claves nuevas: el precio es que **todos los dispositivos suscritos se quedan
    mudos** y tienen que volver a suscribirse.

Tres variables de entorno, en el servicio del viewer en el Swarm:

```
NUXT_VAPID_PUBLIC_KEY=<la clave pública>
NUXT_VAPID_PRIVATE_KEY=<la clave privada>
NUXT_VAPID_SUBJECT=mailto:soporte@ladetec.com
```

El `subject` es un dato de contacto que los servicios de push exigen por si tienen que avisar de
un problema con nuestros envíos. Si no se pone, el código usa `mailto:soporte@ladetec.com` por
defecto; conviene ponerlo explícito y que sea un buzón que alguien lea.

## Paso 2 — Comprobar que el servidor las ve

Después de desplegar, abre esta dirección en el navegador:

```
https://webviewer.ladetec.com/api/alerts/config
```

Tiene que responder:

```json
{"enabled":true,"publicKey":"BEl62iUYgUivxIkv69yViEuiBIa-..."}
```

Si responde `{"enabled":false,"publicKey":null}`, el servidor no está viendo las variables. Las
causas habituales, en orden de frecuencia: el servicio no se reinició después de añadir los
secretos; el nombre de la variable tiene una errata; o se puso solo una de las dos claves (el
código exige **las dos** y, si falta cualquiera, se apaga en vez de funcionar a medias).

La clave pública apareciendo en una respuesta pública es correcto y esperado: para eso es pública.

## Paso 3 — Primera notificación, desde Chrome de escritorio

Aquí todavía no hay app Android. Esto comprueba que el motor y el transporte funcionan, que es la
mitad del riesgo, y se hace en cinco minutos sin tocar el teléfono.

Hace falta que exista una interfaz para suscribirse, y esa interfaz es la fase A2, que aún no
está. Mientras tanto se hace desde la consola del navegador, con la API del navegador en crudo.

!!! warning "El composable `usePushSubscription` NO sirve en la consola"
    Los auto-imports de Nuxt se resuelven **en compilación**, así que `usePushSubscription()`
    no existe como variable global en la página ya construida. El fragmento de abajo hace lo
    mismo que hará el botón de A2, pero llamando directamente a `navigator.serviceWorker` y a
    `pushManager`, que sí están.

Abre <https://webviewer.ladetec.com>, abre las herramientas de desarrollo con F12, ve a la
pestaña *Console* y pega esto de una vez:

```js
const reg = await navigator.serviceWorker.register('/sw.js')
await navigator.serviceWorker.ready
const { publicKey } = await (await fetch('/api/alerts/config')).json()
const b64 = publicKey.replace(/-/g, '+').replace(/_/g, '/')
const raw = atob(b64 + '='.repeat((4 - b64.length % 4) % 4))
const sub = await reg.pushManager.subscribe({
  userVisibleOnly: true,
  applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)),
})
const j = sub.toJSON()
await fetch('/api/alerts/subscribe', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, platform: 'web', locale: navigator.language }),
}).then(r => r.json())
```

Chrome pedirá permiso para enviar notificaciones; acéptalo. Si todo va bien responde
`{endpointHash: "..."}` y el dispositivo queda guardado en `viewer.push_devices`.

Ahora se dispara la notificación. Hace falta sesión de administración, que se abre con la misma
contraseña del panel `/admin` —hoy es el valor del secret `nexrad_viewer_admin_token`, porque
`resolveAdminSecrets` cae a `NUXT_ADMIN_TOKEN` cuando no hay `NUXT_ADMIN_PASSWORD`—. Desde la
misma consola:

```js
await fetch('/api/admin/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ password: 'LA-CONTRASEÑA' }),
}).then(r => r.json())

await fetch('/api/admin/alerts/test', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: '{}',
}).then(r => r.json())
```

La cookie de sesión es `httpOnly` y la pone la respuesta del login; una petición al mismo origen
la manda sola. El cuerpo `'{}'` no es opcional: todos los campos del endpoint tienen valor por
defecto, pero el cuerpo tiene que ser un objeto JSON válido.

Responde con cuántos envíos salieron y cuántos dispositivos había:

```json
{"sent":1,"total":1,"results":[{"ok":true,"statusCode":201,"gone":false}]}
```

Y la notificación aparece en el escritorio. Al hacer clic debe abrir el viewer; si ya estaba
abierto en una pestaña, reutiliza esa pestaña en vez de abrir otra.

!!! tip "Si `sent` es 1 pero no ves nada"
    Mira el centro de notificaciones del sistema operativo: en Windows, el modo «concentración»
    las silencia sin avisar. En Linux con GNOME, una notificación de Chrome con la ventana
    minimizada a veces solo aparece en la bandeja.

## Paso 4 — Empaquetar la app

Bubblewrap es la herramienta oficial de Google que convierte un sitio web con *manifest* en un
proyecto Android. No hay que escribir código Android: lee el `site.webmanifest` que el viewer ya
publica y genera el proyecto entero.

Necesita un JDK 17 y el SDK de Android; Bubblewrap se ofrece a descargarlos él mismo la primera
vez, y conviene dejarle.

```bash
npx @bubblewrap/cli init --manifest https://webviewer.ladetec.com/site.webmanifest
```

Va preguntando. Lo que importa de verdad:

- **Application ID** (el nombre de paquete): algo como `com.ladetec.lamula`. **Esto no se puede
  cambiar nunca** una vez publicado en Play; una app con otro paquete es otra app, y los usuarios
  de la primera no se migran.
- **Display mode**: `standalone`, para que no haya barra de direcciones.
- **Notification delegation**: hay que decir que **sí**. Es la pregunta de la que depende toda la
  fase. Si la versión de Bubblewrap no la hace, se activa en `twa-manifest.json` poniendo
  `"enableNotifications": true` y volviendo a generar con `npx @bubblewrap/cli update`.

Luego se compila:

```bash
npx @bubblewrap/cli build
```

Al terminar deja un `app-release-signed.apk` (para instalar a mano) y un `app-release-bundle.aab`
(para subir a Play), y **imprime la huella SHA-256 del certificado de firma**. Esa huella es el
dato que falta: es lo que Android compara contra nuestro dominio para saber que la app es
legítima. Cópiala.

Dos variables más en el Swarm, y otro reinicio:

```
NUXT_ANDROID_PACKAGE=com.ladetec.webviewer
NUXT_ANDROID_FINGERPRINTS=<las huellas SHA-256, en mayúsculas, con dos puntos, separadas por coma>
```

!!! warning "En Play no hay una huella, hay cuatro"
    Google Play App Signing vuelve a firmar la app con **sus propios** certificados antes de
    distribuirla, y desde la *firma híbrida quantum-ready* esos certificados son más de uno: un
    par clásico RSA-4096 y un par post-cuántico ML-DSA-65. Comprobado contra producción el
    2026-12-19, `NUXT_ANDROID_FINGERPRINTS` necesita **cuatro** huellas separadas por coma:

    1. La de subida, la que imprime Bubblewrap.
    2. La clásica híbrida.
    3. La post-cuántica.
    4. La del bloque *Previous app signing keys* — que resultó ser la que de hecho llevaba el
       teléfono de prueba instalado desde el track de internal testing.

    Las tres de Play salen de la consola por **Protected with Play → Play Store protection →
    Play app signing**. Ese menú se ha movido varias veces de sitio; si no está ahí, escribe
    "Play app signing" en el buscador de arriba del todo y te lleva. Con huellas de menos, los
    deep links dejan de verificar en cuanto la app venga de Play, los enlaces se abren en Chrome
    en vez de dentro de la app, y **no hay ningún error**: simplemente deja de funcionar.

!!! tip "El dato autoritativo lo da el teléfono, no la consola"
    Discutir con la consola de Play sobre cuál de las cuatro huellas toca es perder el tiempo.
    `adb shell pm get-app-links com.ladetec.webviewer` imprime, en su línea `Signatures:`,
    exactamente el digest que Android compara contra `assetlinks.json`. Si ese valor no está en
    la lista que sirve el dominio, no verifica; si está, verifica. Es la prueba más corta.

Comprueba que el fichero salió bien:

```bash
curl -s https://webviewer.ladetec.com/.well-known/assetlinks.json
```

Tiene que devolver una lista con un objeto que mencione tu paquete y **todas** tus huellas, no
`[]`. Pero Android no lee tu dominio directamente: lee el verificador de Google, que cachea por
su cuenta, así que comprueba también lo que ve él:

```bash
curl -s -G 'https://digitalassetlinks.googleapis.com/v1/statements:list' \
  --data-urlencode 'source.web.site=https://webviewer.ladetec.com' \
  --data-urlencode 'relation=delegate_permission/common.handle_all_urls'
```

Tiene que devolver un `statement` por huella. Si el dominio ya sirve la lista buena y aquí falta
alguna, es caché: espera y reintenta antes de dar nada por roto.

## Paso 5 — La puerta A0

Instala el APK en un teléfono real (`adb install app-release-signed.apk`, o pasándolo por archivo
y abriéndolo), o instala la app desde el track de internal testing de Play, que es lo que de
verdad se parece a producción.

Antes de nada, fuerza la verificación de dominio y compruébala, porque Android cachea el
resultado y una instalación hecha antes de que `assetlinks.json` estuviera bien se queda con el
"no" pegado:

```bash
adb shell pm set-app-links --package com.ladetec.webviewer 0 all
adb shell pm verify-app-links --re-verify com.ladetec.webviewer
adb shell pm get-app-links com.ladetec.webviewer
```

La última línea tiene que decir `webviewer.ladetec.com: verified`. Un `1024`
(`STATE_FIRST_VERIFIER_DEFINED`) significa que el verificador de Google respondió que no, y casi
siempre es que falta una huella: compara la línea `Signatures:` con la lista del paso 4.

Abre la app una vez, acepta el permiso de notificaciones —en Android 13 y posteriores el sistema
lo pide aparte— y suscríbete igual que en el paso 3.

!!! tip "En una TWA no hay consola... hasta que la hay"
    La TWA no tiene barra de direcciones, así que no hay DevTools a mano ni candadito para los
    permisos del sitio. Las dos cosas se resuelven desde el escritorio: con el teléfono por USB,
    `chrome://inspect/#devices` lista la página de la TWA y el botón **inspect** abre DevTools
    apuntando a ella, que es donde se pega el fragmento del paso 3. Y si el permiso de
    notificaciones quedó rechazado, se arregla abriendo el mismo origen en una pestaña normal de
    Chrome del teléfono, donde el candadito sí existe: es el mismo perfil y el mismo origen, así
    que la TWA hereda el cambio.

!!! danger "Tocar el permiso de notificaciones revoca la suscripción"
    Resetear o cambiar el permiso del sitio invalida el `endpoint` que ya estaba guardado. El
    siguiente envío recibe un 404 o un 410 y `server/utils/push.ts` borra la fila, que es el
    comportamiento correcto. El efecto práctico es desconcertante: el teléfono deja de recibir
    y `/api/admin/alerts/test` responde `{"sent":1,"total":1}` tan contento, porque ese 1 es
    **otro** dispositivo —el escritorio del paso 3— y la notificación está llegando a otra
    pantalla. Siempre que toques el permiso, vuelve a suscribir, y dispara contra un dispositivo
    concreto pasando su `endpointHash` en el cuerpo en vez de a todos.

    Consecuencia para A2: `usePushSubscription` tiene que re-suscribir en **cada** arranque, no
    solo la primera vez. `POST /api/alerts/subscribe` es idempotente por `endpoint_hash`, así
    que re-suscribir siempre sale gratis.

Luego **cierra la app del todo** (deslízala fuera de la lista de aplicaciones recientes), apaga la
pantalla, y dispara `POST /api/admin/alerts/test` desde el escritorio.

La puerta se da por pasada si se cumplen las tres cosas:

1. La notificación **llega** con la app cerrada y la pantalla apagada.
2. Muestra **el icono y el nombre de LAMULA**, no los de Chrome.
3. Al tocarla, el enlace abre **dentro de la app**, no en una pestaña de Chrome.

La 2 no hace falta juzgarla a ojo. Con la notificación todavía en la bandeja, esto dice quién la
publicó:

```bash
adb shell dumpsys notification --noredact | grep -iE "pkg=com.ladetec|pkg=com.android.chrome"
```

Un `pkg=com.ladetec.webviewer` es delegación funcionando; un `pkg=com.android.chrome` es que no
delegó. Y que la delegación esté siquiera declarada en el APK se comprueba sin disparar nada:

```bash
adb shell dumpsys package com.ladetec.webviewer | grep -i delegation
```

Tiene que aparecer un `DelegationService`. Si no aparece, Bubblewrap no puso
`"enableNotifications": true` y hay que rehacer el paquete; ninguna otra cosa lo arregla.

Si falla la 1, la delegación de notificaciones no funciona en ese Chrome o el permiso de Android
13 no se concedió. Si falla la 2, la delegación funciona pero la app no se declaró como receptora.
Si falla la 3, el `assetlinks.json` no verifica: casi siempre es la huella equivocada o el fichero
no accesible, y se diagnostica con `pm get-app-links` como en el paso anterior.

!!! note "Un falso culpable que cuesta tiempo"
    En un Samsung, `logcat` enseña al gestor de batería congelando la app
    (`FreecessController: BG freezed`, `ActivityManager: freezing <pid> com.ladetec.webviewer`) y
    es muy tentador culparlo de que la notificación no llegue. En la verificación del 2026-12-19
    no era eso: el teléfono simplemente no estaba suscrito, por lo del permiso de arriba. Antes
    de pelearte con la batería, confirma con qué `endpointHash` estás disparando.

Si falla la 1 de forma irrecuperable, **para aquí y avísanos**: hay que revaluar Capacitor con FCM
antes de construir la interfaz de A2. El motor de A1 no cambia en ese escenario.

---

## Resultado: puerta pasada el 2026-12-19

Verificado sobre un teléfono Samsung con Chrome 159 y la app instalada desde el track de internal
testing de Play. Los tres criterios se cumplen: la notificación llega con la app deslizada fuera
de recientes y la pantalla apagada, y al tocarla abre dentro de la app, no en Chrome.

**La suposición en la que se apoyaba el plan entero queda confirmada**: la delegación de
notificaciones de Chrome a la TWA funciona. No hay que revaluar Capacitor con FCM, y A2 sigue
siendo lo que estaba planeado.

Lo que costó llegar ahí, que es lo que esta página documenta y antes no decía: las cuatro huellas
de la firma híbrida de Play, y que tocar el permiso de notificaciones revoca la suscripción en
silencio.

---

## Lo que A0 deja pendiente a propósito

- **No hay interfaz para suscribirse ni para crear reglas.** Es la fase A2, y depende de que las
  seis PR del rediseño se mergeen primero (usa componentes que solo existen en esa rama).
- **No hay política de privacidad publicada.** Google Play la exige, y el formulario de *Data
  Safety* hay que rellenarlo declarando que guardamos una ubicación y un identificador de
  dispositivo. Es la fase A3.
- **El motor todavía no evalúa nada solo.** Las reglas y los disparadores existen y están
  probados; el proceso que corre cada 30 segundos mirando los volúmenes nuevos es la fase A1.3.
