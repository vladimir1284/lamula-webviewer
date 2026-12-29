/* Service worker de LAMULA WebViewer — decisión 64, fase A0.
 *
 * ESCRITO A MANO — a diferencia del resto de public/, que lo genera
 * scripts/build-assets.mjs. Queda fuera de eslint (public/ está ignorado).
 *
 * Alcance deliberadamente mínimo: SOLO notificaciones push. Nada de caché ni
 * de estrategias offline todavía (eso es A4.5) — un SW que intercepta `fetch`
 * sin una política pensada rompe los range requests con los que OpenLayers lee
 * los COG de R2, que es el camino crítico de toda la app.
 *
 * Lo registra composables/usePushSubscription.ts, a petición del usuario — no
 * en el arranque: un visitante que nunca activa alertas no necesita un SW.
 */

// Tomar el control sin esperar a que se cierren las pestañas abiertas: así una
// publicación nueva no deja a medio mundo con el SW viejo.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  // Un push sin datos (o con datos ilegibles) no puede tumbar el handler: el
  // navegador mostraría igualmente una notificación genérica del sistema.
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  }
  catch {
    payload = {}
  }

  const title = payload.title || 'LAMULA'
  const url = payload.url || '/'

  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/android-chrome-192x192.png',
      badge: '/favicon-48x48.png',
      // `tag` + `renotify` : una celda que avanza REEMPLAZA su notificación
      // anterior en vez de apilar una por volumen, pero vuelve a avisar.
      tag: payload.tag || 'lamula',
      renotify: Boolean(payload.tag),
      data: { url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/'

  event.waitUntil(
    (async () => {
      let target = new URL(url, self.location.origin)
      // Un aviso nuestro nunca saca al usuario a otro sitio.
      if (target.origin !== self.location.origin) target = new URL('/', self.location.origin)
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })

      // Si ya hay una ventana de la app, se reusa y se navega: abrir una
      // segunda pestaña por notificación es la forma rápida de que el usuario
      // desactive las alertas.
      for (const client of windows) {
        if (new URL(client.url).origin === target.origin && 'navigate' in client) {
          await client.focus()
          return client.navigate(target.href)
        }
      }
      return self.clients.openWindow(target.href)
    })(),
  )
})
