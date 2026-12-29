// Emisor de Web Push (decisión 64). Envuelve `web-push` para que el resto del
// servidor no sepa del transporte: el motor de alertas de A1 llama a
// `sendPushTo()` y no se entera de si por debajo hay VAPID o FCM nativo.
import { createHash } from 'crypto'
// `web-push` v4 es ESM puro y exporta SOLO nombres, sin `default`: un
// `import webpush from 'web-push'` compila en Vitest (Vite interopera) pero
// revienta en el ESM nativo de Nitro con "does not provide an export named
// 'default'". Su `sendNotification` ya viene con `.bind()` aplicado, así que
// usarlo suelto es seguro.
import { sendNotification } from 'web-push'
import type { PushPayload } from '#shared/contract'
import type { AlertsDal, PushDevice } from '../dal/alerts-types'

/**
 * Una alerta de radar caduca: pasados 15 min, el volumen que la motivó ya no
 * es «ahora» y entregarla confunde más de lo que informa.
 */
export const PUSH_TTL_S = 900

/** Cuánto esperan las reglas de un dispositivo caducado a que vuelva. */
export const PUSH_GONE_RETENTION_DAYS = 90

export interface VapidConfig {
  subject: string
  publicKey: string
  privateKey: string
}

/** `sha256(endpoint)` — la identidad del suscriptor (ver shared/contract/alerts.ts). */
export function hashEndpoint(endpoint: string): string {
  return createHash('sha256').update(endpoint).digest('hex')
}

/**
 * Puro: `topic` para la cabecera del push service, derivado del `tag`.
 *
 * `web-push` EXIGE que `topic` sea base64url de 32 caracteres como mucho, y
 * lanza ANTES de hacer la petición HTTP si no lo es. Los tags del motor de
 * alertas (`cell_dbz:HGX:123`) llevan `:`, así que pasarlos tal cual tumbaba
 * todos los envíos del evaluador con `http_status` NULL — el camino de
 * `/api/admin/alerts/test` no manda `tag` y por eso parecía sano.
 *
 * Se hashea en vez de recortar caracteres ilegales porque el hash conserva lo
 * único que el coalescing necesita (mismo sujeto → mismo topic) sin poder
 * colisionar por saneado: `a:b` y `ab` se recortarían al mismo valor.
 */
export function pushTopic(tag: string): string {
  return createHash('sha256').update(tag).digest('base64url').slice(0, 32)
}

/**
 * Puro: resuelve la configuración VAPID o `null` si está incompleta. Sin par de
 * claves no se envía nada y nunca se inventa un valor por defecto — misma
 * postura que `resolveAdminSecrets` con el secreto de sesión.
 */
export function resolveVapid(cfg: {
  vapidPublicKey?: string
  vapidPrivateKey?: string
  vapidSubject?: string
}): VapidConfig | null {
  const publicKey = cfg.vapidPublicKey?.trim()
  const privateKey = cfg.vapidPrivateKey?.trim()
  if (!publicKey || !privateKey) return null

  // El subject debe ser un URI `https:` o `mailto:`; un placeholder de
  // localhost hace que algunos push services respondan 403 BadJwtToken.
  const subject = cfg.vapidSubject?.trim() || 'mailto:soporte@ladetec.com'
  return { subject, publicKey, privateKey }
}

/**
 * El transporte se INYECTA en vez de llamar a `web-push` directo: así los
 * tests no necesitan mockear el módulo (mockear una función que devuelve una
 * promesa rechazada deja rechazos sin manejar al limpiar el registro del mock)
 * y el motor de alertas de A1 puede probarse con un transporte falso.
 */
export type PushTransport = (
  subscription: { endpoint: string, keys: { p256dh: string, auth: string } },
  payload: string,
  options: Record<string, unknown>,
) => Promise<{ statusCode: number }>

export const webPushTransport: PushTransport = (subscription, payload, options) =>
  sendNotification(subscription, payload, options)

export type PushResult =
  | { ok: true, statusCode: number }
  | { ok: false, statusCode: number | null, gone: boolean, error: string }

/**
 * Envía a un dispositivo y concilia su estado en la base:
 *   - 404/410 = la suscripción ya no existe → se marca caducada (no se
 *     reintenta) pero NO se borra: sus reglas esperan a que el navegador vuelva.
 *   - cualquier otro fallo = recuperable → se incrementa `fail_count`.
 * No lanza: el llamador recorre N dispositivos y uno roto no puede abortar el resto.
 */
export async function sendPushTo(
  dal: AlertsDal,
  device: PushDevice,
  payload: PushPayload,
  vapid: VapidConfig,
  transport: PushTransport = webPushTransport,
): Promise<PushResult> {
  try {
    const res = await transport(
      {
        endpoint: device.endpoint,
        keys: { p256dh: device.p256dh, auth: device.auth },
      },
      JSON.stringify(payload),
      {
        vapidDetails: vapid,
        TTL: PUSH_TTL_S,
        urgency: 'high',
        // `topic` coalesce en el push service: una celda que avanza reemplaza
        // su notificación anterior en vez de apilar una por volumen.
        ...(payload.tag ? { topic: pushTopic(payload.tag) } : {}),
      },
    )
    await dal.markDeviceOk(device.endpointHash)
    return { ok: true, statusCode: res.statusCode }
  }
  catch (err) {
    const statusCode = typeof (err as { statusCode?: number }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : null
    const gone = statusCode === 404 || statusCode === 410

    if (gone) await dal.markDeviceGone(device.endpointHash, new Date().toISOString())
    else await dal.markDeviceFailed(device.endpointHash)

    return {
      ok: false,
      statusCode,
      gone,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
