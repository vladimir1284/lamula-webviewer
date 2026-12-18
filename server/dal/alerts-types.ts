import type { PushPlatform, PushSubscriptionInput } from '#shared/contract'

/** Un dispositivo suscrito, tal como lo necesita el emisor de notificaciones. */
export interface PushDevice {
  endpointHash: string
  endpoint: string
  p256dh: string
  auth: string
  platform: PushPlatform
  locale: string | null
}

/**
 * Escrituras del viewer sobre `viewer.push_devices` (decisión 39: el schema
 * `viewer` es dominio de este repo). Separado de `FeedbackDal` a propósito —
 * comparten conexión, no responsabilidad.
 */
export interface AlertsDal {
  /** Alta o actualización por `endpoint_hash`; re-suscribirse no duplica filas. */
  upsertDevice(
    endpointHash: string,
    input: PushSubscriptionInput,
    userAgent?: string | null,
  ): Promise<void>
  removeDevice(endpointHash: string): Promise<void>
  getDevice(endpointHash: string): Promise<PushDevice | null>
  listDevices(): Promise<PushDevice[]>
  /** Tras una entrega aceptada: sella `last_ok_at` y reinicia `fail_count`. */
  markDeviceOk(endpointHash: string): Promise<void>
  /** Tras un fallo recuperable (no 404/410): incrementa el contador. */
  markDeviceFailed(endpointHash: string): Promise<void>
}
