// Contrato de las alertas push (decisión 64). Compartido server/cliente.
//
// Alcance de la fase A0: solo el registro del dispositivo. Las reglas, los
// disparadores y el libro mayor de deduplicación llegan en A1 — se añaden
// aquí mismo para que cliente y servidor sigan compartiendo una sola fuente.
//
// El sujeto de una suscripción es el DISPOSITIVO, no una cuenta: el `endpoint`
// que acuña el navegador ya es único por (navegador, origen), así que
// `sha256(endpoint)` identifica al suscriptor sin inventar login. El precio,
// asumido y declarado: las reglas no se sincronizan entre dispositivos.
import { z } from 'zod'

/** Transporte de entrega. `web` = Web Push (navegador y TWA); `android` queda reservado para FCM nativo. */
export const PUSH_PLATFORMS = ['web', 'android'] as const
export type PushPlatform = (typeof PUSH_PLATFORMS)[number]

export const zPushPlatform = z.enum(PUSH_PLATFORMS)

/** Lo que el navegador devuelve de `pushManager.subscribe()`, acotado. */
export const zPushSubscriptionInput = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    // Clave pública P-256 del cliente y secreto de autenticación, ambos
    // base64url. Sin ellos `web-push` no puede cifrar el payload.
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(128),
  }),
  platform: zPushPlatform.default('web'),
  // Idioma con el que se redactará la notificación; vacío = el `defaultLocale`.
  locale: z.string().max(16).optional().nullable(),
})
export type PushSubscriptionInput = z.infer<typeof zPushSubscriptionInput>

/** Para dar de baja: basta el endpoint, que es la identidad. */
export const zPushUnsubscribeInput = z.object({
  endpoint: z.string().url().max(2000),
})
export type PushUnsubscribeInput = z.infer<typeof zPushUnsubscribeInput>

/**
 * Payload que viaja cifrado hasta el service worker. `url` es un deep link del
 * contrato de URL (decisión 23) — la notificación no necesita UI nueva para el
 * camino «ver qué pasa»: abre el volumen y la celda que la disparó.
 */
export const zPushPayload = z.object({
  title: z.string().min(1),
  body: z.string().min(1),
  url: z.string().min(1),
  /** Agrupa notificaciones que se reemplazan entre sí (una celda que avanza). */
  tag: z.string().max(64).optional(),
})
export type PushPayload = z.infer<typeof zPushPayload>
