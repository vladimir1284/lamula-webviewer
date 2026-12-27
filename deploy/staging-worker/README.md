# Staging en Cloudflare con datos del live

`https://lamula-webviewer-staging.pages.dev` — proyecto de Pages
`lamula-webviewer-staging`, rama de producción `rediseno`.

## Qué es y qué no

El viewer de producción es un contenedor Node (SSR) en el Swarm, y Cloudflare
solo hace de DNS/CDN (D38). Un staging en Cloudflare no puede ser eso: ahí no
hay Nitro ni acceso al Postgres interno. Así que este staging es **la SPA
estática más un Worker de borde** que resuelve los datos contra producción.

Sirve para mirar el rediseño con datos reales desde cualquier parte. No sirve
para validar el SSR, el DAL ni nada del lado servidor.

## Qué hace `worker.js`

- `/api/*` → proxy a `https://webviewer.ladetec.com`, **solo GET/HEAD**; todo
  lo demás responde 405, así un preview nunca escribe en la base de feedback de
  producción. Se reenvían `x-feedback-token` y `accept-language` (sin el primero
  `/api/feedback/mine` devuelve 400).
- `/r2/*` → proxy a `https://nexrad-raster.ladetec.com` con `Range`
  passthrough, y las respuestas JSON de `/api/` se reescriben para que
  `cog_url` apunte a `/r2/...`.

El rodeo por `/r2/` es por CORS: la lista blanca del bucket no incluye el
origen del staging (verificado origen por origen) y es configuración de
producción — un preview no justifica tocarla. Por el proxy los COGs y los JSON
de viento y rayos salen same-origin, y el CORS deja de existir como problema.

## Desplegar

```bash
STAGING_SPA=1 npx nuxt generate  # genera .output/public (con index.html)
cp deploy/staging-worker/worker.js .output/public/_worker.js
npx wrangler pages deploy .output/public \
  --project-name=lamula-webviewer-staging --branch=rediseno --commit-dirty=true
```

`STAGING_SPA=1` pone `ssr: false` en `nuxt.config.ts`. Sin la variable el build
es el de producción (SSR), así que tras desplegar hay que volver a correr
`pnpm build` antes de `pnpm test:e2e` o `pnpm preview`.

## Sobre `wrangler.jsonc`

Describe el despliegue como Worker con assets, que es la forma moderna y la
preferible. No se usa todavía: el token de Cloudflare de este entorno no tiene
*Workers Scripts: Edit* (`Authentication error [code: 10000]`), así que el
proyecto se creó en Pages legacy con `wrangler pages project create … --force`.
Con un token completo, `npx wrangler deploy` desde este directorio sustituye al
bloque de arriba. El mismo permiso que falta bloquea el Worker de docs (D63).
