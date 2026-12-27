// Worker del staging de Cloudflare Pages (no es parte del build de Nuxt).
//
// El staging es una SPA estática: no hay servidor Nitro, así que la API la
// sirve la producción. Dos piezas:
//
//   /api/*  proxy de solo lectura a webviewer.ladetec.com (GET/HEAD; cualquier
//           escritura devuelve 405 para que un preview jamás toque la base de
//           feedback de producción).
//   /r2/*   proxy a nexrad-raster.ladetec.com. El bucket R2 tiene una lista
//           blanca de CORS que no incluye este origen (y es config de
//           producción, no se toca por un staging), así que los COGs y los
//           JSON de viento/rayos se sirven same-origin por acá. Por eso las
//           respuestas JSON de /api/ se reescriben: el `cog_url` absoluto que
//           produce el DAL de producción pasa a `/r2/...`.
const UPSTREAM = 'https://webviewer.ladetec.com'
const R2 = 'https://nexrad-raster.ladetec.com'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/r2/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('staging es de solo lectura', { status: 405 })
      }
      const range = request.headers.get('range')
      const res = await fetch(R2 + url.pathname.slice('/r2'.length) + url.search, {
        method: request.method,
        headers: range ? { range } : {},
      })
      // Same-origin: no hacen falta cabeceras CORS, solo las de rango.
      const headers = new Headers()
      for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'cache-control', 'content-encoding']) {
        const v = res.headers.get(k)
        if (v) headers.set(k, v)
      }
      return new Response(res.body, { status: res.status, headers })
    }

    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('staging es de solo lectura', { status: 405 })
      }
      // `x-feedback-token` se reenvía o `/api/feedback/mine` responde 400: es
      // un token opaco de localStorage y el camino es de solo lectura.
      const fwd = new Headers({ accept: request.headers.get('accept') ?? 'application/json' })
      for (const k of ['x-feedback-token', 'accept-language']) {
        const v = request.headers.get(k)
        if (v) fwd.set(k, v)
      }
      const res = await fetch(new URL(url.pathname + url.search, UPSTREAM), {
        method: request.method,
        headers: fwd,
      })
      const headers = new Headers(res.headers)
      headers.set('cache-control', 'no-store')
      headers.delete('content-length') // el cuerpo cambia de tamaño al reescribir
      if ((res.headers.get('content-type') ?? '').includes('json')) {
        const body = (await res.text()).split(R2).join(url.origin + '/r2')
        return new Response(body, { status: res.status, headers })
      }
      return new Response(res.body, { status: res.status, headers })
    }

    const asset = await env.ASSETS.fetch(request)
    if (asset.status === 404 && request.headers.get('accept')?.includes('text/html')) {
      const index = await env.ASSETS.fetch(new URL('/index.html', url))
      return new Response(index.body, { status: 200, headers: index.headers })
    }
    return asset
  },
}
