# Informe: rediseño «Tinta y cielo» (D62/D63)

El paquete `lamula-rediseno.zip` está implementado entero: las fases F0 a F5
del brief, en seis PRs apilados. F6 es infraestructura y es tuya.

---

## Los seis PRs

Van apilados: cada uno apunta al anterior, así que se revisan y se funden en
orden. El último (#35) contiene el resultado completo.

| PR | Rama | Qué trae |
|---|---|---|
| [#30](https://github.com/vladimir1284/lamula-webviewer/pull/30) | `feat/rediseno-tinta-y-cielo` | **F0** · base del paquete: tokens, Tailwind, tema, logo, Storybook, Worker de docs, D62 y D63 |
| [#31](https://github.com/vladimir1284/lamula-webviewer/pull/31) | `feat/rediseno-f1-tema-primitivas` | **F1** · tema vivo, mapa base por tema y las cinco primitivas |
| [#32](https://github.com/vladimir1284/lamula-webviewer/pull/32) | `feat/rediseno-f2-movil` | **F2** · pantalla móvil: pastilla, hojas, tocar el mapa, primera carga por cercanía |
| [#33](https://github.com/vladimir1284/lamula-webviewer/pull/33) | `feat/rediseno-f3-escritorio` | **F3** · panel izquierdo, barra superior, leyenda y zoom |
| [#34](https://github.com/vladimir1284/lamula-webviewer/pull/34) | `feat/rediseno-f4-tokens` | **F4** · el resto a tokens + `check-tokens` en CI |
| [#35](https://github.com/vladimir1284/lamula-webviewer/pull/35) | `feat/rediseno-f5-cierre` | **F5** · export por tema, goldens, `og-image.jpg`, docs |

Mosaico y radar único cambiaron **a la par** en cada fase, como pediste: la
paridad de D48 no se rompe en ningún commit intermedio.

Cada PR pasó la puerta completa antes de abrirse: `lint`, `typecheck`, `test`,
`check:i18n`, `build`, `test:e2e` y `build-storybook`. En el último: **822
tests unitarios, 125 e2e, 11 goldens**, más `check:tokens`, `mkdocs build
--strict` y `pnpm shot:export`.

---

## Decisiones que tomé yo y puedes revertir

El brief dejaba cuatro preguntas abiertas. Al trabajar sin ti, las decidí con
un supuesto explícito. Las tres primeras son tuyas para confirmar.

### 1. Categorías de reflectividad en palabras — **pendiente de tu experto**

Implementadas tal cual las propone el brief:

| dBZ | Palabra |
|---|---|
| < 15 | Muy ligera |
| 15–30 | Ligera |
| 30–40 | Moderada |
| 40–50 | Fuerte |
| 50–60 | Muy fuerte |
| ≥ 60 | Posible granizo |

Están marcadas como **propuesta pendiente de validación**, igual que las
paletas (puerta M2). La tabla vive sola en `shared/products/categories.ts`
con un test que fija los cortes: cambiar uno es cambiar dos líneas, y ningún
otro módulo los conoce.

Solo aplican a productos en dBZ; para velocidad o acumulados la tarjeta
muestra valor y unidad a secas.

### 2. Tema de la cinta del export — **sigue al tema del usuario**

El export es WYSIWYG desde D40: una cinta oscura bajo un mapa claro se lee
como un recorte de otra captura. Si prefieres que sea siempre clara, es una
constante en `utils/export/chrome.ts` (`spec.theme ?? 'dark'` → el valor fijo
que quieras).

Mira `test-results/export-samples/` — la franja y el superpuesto están ahí.

### 3. Dominio de las docs — **no decidido**

Es tuyo (F6, abajo).

### 4. Managed Transform de geolocalización — **implementada con degradación**

La primera carga intenta el radar más cercano con `cf-iplatitude` /
`cf-iplongitude`. **Sin la Managed Transform activada no pasa nada malo**: no
hay cabeceras, y se abre el primer radar del catálogo, exactamente como hoy.
Actívala solo si quieres el comportamiento.

---

## Lo que encontré por el camino

Cosas que no estaban en el brief y que importan:

**Un fallo latente de hace cinco versiones de schema.** `prefs.base` se
escribía en `lamula:prefs` y **no lo leía nadie**: elegir un mapa base y
volver a entrar lo perdía. Salió al definir la precedencia del default por
tema. Arreglado en F1.

**La frescura se calculaba en el servidor.** El reloj del servidor y el del
navegador no coinciden; con unos minutos de desfase deciden distinto sobre el
umbral de 30 min, y Vue conserva las clases del servidor aunque actualice el
texto. Resultado: **una pastilla ámbar que dice «En vivo»**. Lo vi al
capturar la tarjeta OG con el reloj falseado, pero un usuario con el reloj
adelantado lo sufre igual. Arreglado en F5.

**La leyenda creció hasta comerse medio mapa.** Su SVG tiene `viewBox`
320×46 y `w-full`; al bajarla a la hoja del tiempo, a 1280 px se estiró a 184
px de alto y el `pointerdown` de un paneo caía sobre ella — la animación dejó
de pausarse. Lo cazó un e2e de paneo del mosaico, no la vista.

**El teal chocaba con el dato.** El teal de los anillos de cobertura cae donde
la escala de dBZ pone sus valores bajos (cian), así que un anillo sobre lluvia
ligera se leía como medida. Pasa al acento del sistema, que se eligió
precisamente por no existir en esa escala.

Los diez hallazgos están escritos como sub-viñetas de D62 en
`docs/decisiones.md`, al estilo de D58/D60.

---

## Lo que queda fuera de código: F6

1. Comprobar que `CLOUDFLARE_API_TOKEN` tiene permiso **Workers Scripts: Edit**
   (ya existe para Pages).
2. El primer push a `main` crea el Worker `lamula-webviewer-docs`.
3. Mover el dominio de las docs del proyecto de Pages al Worker (*Custom
   domains*, o `routes` en `deploy/docs-worker/wrangler.jsonc`) y comprobar
   `/`, `/sistema-diseno/` y `/storybook/`.
4. Borrar el proyecto de Pages cuando el Worker responda en el dominio.
5. Opcional: activar la Managed Transform *Add visitor location headers* en la
   zona del visor (ver supuesto 4).

---

## Para mirar antes de aprobar

Capturas generadas en el contenedor, **sin commitear**:

- `test-results/rediseno/` — escritorio a 1440 y 1280, móvil a 390 y 360,
  claro y oscuro, radar y mosaico, y el panel de capas abierto. Compáralas con
  `design/mockups/`.
- `test-results/export-samples/` — las dos modalidades de chrome del export,
  más los GIF de rayos y de secuencia del mosaico.
- `e2e/golden.spec.ts-snapshots/` — los 10 goldens regenerados (siguen
  apagados por defecto; se corren con `GOLDENS=1`).

Y lo que de verdad conviene: `pnpm dev:fixture` + `pnpm dev:cogs`, y darle
una vuelta en los dos temas.

---

## Dos cosas que el rediseño no resuelve

**Nombres de ciudad.** Los mockups dicen «AMX · Miami, FL», pero el contrato
no los trae (pendiente desde D59) y escribirlos a mano rompería la regla de
ser radar-agnóstico. La interfaz muestra el código y el buscador busca por
código; el hueco está preparado para cuando el pipeline publique un `name`.

**Revisión del inglés.** Los catálogos i18n están completos y con paridad,
pero la terminología NWS en inglés sigue sin revisar por el experto — eso ya
venía pendiente de F5/D52, no lo introduce el rediseño.

---

## Staging en Cloudflare con datos del live

`https://lamula-webviewer-staging.pages.dev` (proyecto de Pages
`lamula-webviewer-staging`, rama de producción `rediseno`).

Lo que es y lo que no: el viewer de producción es un contenedor Node (SSR) en
el Swarm y Cloudflare solo hace de DNS/CDN (D38); un staging en Pages no puede
ser eso, porque ahí no hay Nitro ni acceso a Postgres. Así que el staging es
**la SPA estática del rediseño más un Worker de borde**
(`deploy/staging-worker/worker.js`, copiado a `.output/public/_worker.js` en el
despliegue) que resuelve los datos:

- `/api/*` → proxy a `https://webviewer.ladetec.com`, **solo GET/HEAD**: todo lo
  demás responde 405. Así un preview nunca escribe en la base de feedback de
  producción. Se reenvían `x-feedback-token` y `accept-language` (sin el primero
  `/api/feedback/mine` devuelve 400).
- `/r2/*` → proxy a `https://nexrad-raster.ladetec.com` con `Range`
  passthrough, y las respuestas JSON de `/api/` se reescriben para que `cog_url`
  apunte a `/r2/...`. Motivo: la lista blanca de CORS del bucket R2 no incluye
  este origen, y es configuración de producción — un staging no justifica
  tocarla. Por el proxy los COGs y los JSON de viento/rayos salen same-origin y
  el CORS deja de existir como problema.

Verificado en navegador a 1280×800: `/AMX/153` y `/mosaic/GULF/153` redirigen al
último volumen, pintan raster con datos vivos y **cero peticiones fallidas**.

Para volver a desplegarlo tras un cambio:

```bash
pnpm build                       # genera .output/public
cp deploy/staging-worker/worker.js .output/public/_worker.js
npx wrangler pages deploy .output/public \
  --project-name=lamula-webviewer-staging --branch=rediseno --commit-dirty=true
```

Dos avisos:

- El build de la SPA sale de un `nuxt.config.ts` parcheado con `ssr: false`
  **solo para esa pasada**; el parche ya está revertido en el repo. Si querés
  automatizarlo, lo limpio es una variable de entorno, no un parche a mano.
- El token de Cloudflare de este contenedor **no tiene permisos de Workers
  Scripts ni de R2** (`Authentication error [code: 10000]` en
  `wrangler deploy` y en `wrangler r2 bucket list`). Por eso el staging va por
  Pages legacy (`wrangler pages project create … --force`) y por eso el CORS del
  bucket se esquivó en vez de editarse. Lo mismo bloquea el paso 1 de F6.
