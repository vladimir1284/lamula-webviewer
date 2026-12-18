// `applicationServerKey` de `pushManager.subscribe()` solo acepta un
// ArrayBuffer/Uint8Array, mientras que el servidor publica la clave VAPID como
// base64url. La conversión es pura y tiene su test.
// `Uint8Array<ArrayBuffer>` y no `Uint8Array` a secas: desde TS 5.7 el tipo es
// genérico sobre `ArrayBufferLike`, y `applicationServerKey` solo acepta un
// `BufferSource` respaldado por `ArrayBuffer` (no por `SharedArrayBuffer`).
export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  // base64url → base64 estándar, con el relleno que el navegador exige.
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')

  const raw = atob(normalized)
  const output = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i)
  return output
}

/** Lo que `PushSubscription.toJSON()` devuelve, acotado a lo que el API necesita. */
export interface SerializedSubscription {
  endpoint: string
  keys: { p256dh: string, auth: string }
}

/**
 * `toJSON()` no está tipado con garantías en todos los navegadores, así que se
 * normaliza aquí y se devuelve `null` si falta cualquier pieza — mandar una
 * suscripción sin claves al servidor produce un 400 que no dice nada útil.
 */
export function serializeSubscription(sub: PushSubscription): SerializedSubscription | null {
  const json = sub.toJSON() as { endpoint?: string, keys?: Record<string, string> }
  const endpoint = json.endpoint
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!endpoint || !p256dh || !auth) return null
  return { endpoint, keys: { p256dh, auth } }
}
