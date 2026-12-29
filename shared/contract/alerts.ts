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
  /**
   * Endpoint que este navegador tenía antes, si cambió. Es una credencial
   * portadora (ver `server/utils/push-identity.ts`): presentarlo demuestra que
   * es el mismo dispositivo y le devuelve sus reglas.
   */
  previousEndpoint: z.string().url().max(2000).optional().nullable(),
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

// ---------------------------------------------------------------------------
// Reglas y disparadores (fase A1)
// ---------------------------------------------------------------------------

/**
 * Los seis disparadores de la v1. `tvs` NO sale del `kind` homónimo del
 * contrato del pipeline —ese valor del enum no fluye— sino de `attrs.tvs` en
 * una fila `meso`; ver el comentario de `MesoAttrs.tvs` en `attrs.ts`.
 */
export const ALERT_TRIGGERS = [
  'tvs',
  'meso',
  'cell_dbz',
  'forecast_entry',
  'lightning',
  'radar_down',
] as const
export type AlertTrigger = (typeof ALERT_TRIGGERS)[number]

/**
 * Geometría de una regla. `point` = un punto guardado con radio (casa, finca,
 * aeródromo); `site` = el alcance entero de un radar, sin geometría de usuario.
 *
 * `domain` (un dominio de mosaico completo) queda FUERA de la v1 a propósito:
 * los fenómenos son por sitio, así que un dominio es el fan-out de sus
 * `site_ids` — útil, pero sin caso de uso pedido y sin fixture que lo ejercite.
 */
export const ALERT_SCOPES = ['point', 'site'] as const
export type AlertScope = (typeof ALERT_SCOPES)[number]

export const zAlertTrigger = z.enum(ALERT_TRIGGERS)
export const zAlertScope = z.enum(ALERT_SCOPES)

/**
 * UMBRALES PROVISIONALES — pendientes de validación del experto de dominio,
 * misma clase de puerta que las paletas (M2) y la semántica de tracks (D25).
 * El razonamiento de cada cifra, para que el experto discuta números y no
 * código:
 *
 *  - `meso.minRank` = 5: la «convención NWS de fuerte» que ya usa la capa de
 *    fenómenos (`MESO_SEVERE_RANK` en `utils/map/phenomena-layer.ts`).
 *  - `cellDbz.minDbz` = 55: por encima de `veryStrong` (50 dBZ en
 *    `shared/products/categories.ts`) y por debajo de `hail` (60). En Florida
 *    en verano 50 dBZ es rutina; 55 es el primer corte que no lo es.
 *  - `forecastEntry.minDbz` = 50: listón más bajo a propósito — el valor de
 *    este disparador es la anticipación, no la severidad.
 *  - `lightning.minStrikes` = 1: una descarga dentro del radio importa; el
 *    ruido lo cortan el intervalo mínimo y el tope diario, no el umbral.
 *  - `radarDown.minMinutes` = 30: `FRESH_MAX_MINUTES` del propio contrato, el
 *    mismo corte que pinta la insignia de frescura.
 *  - `radiusKm` = 30: una celda a 30 km a 30 kt llega en ~35 min — margen para
 *    reaccionar sin alertar de lo que pasa a 200 km.
 *  - `minIntervalS` = 1800 y `dailyCap` = 20: sin ellos una línea de turbonada
 *    son cuarenta notificaciones.
 */
export const DEFAULT_ALERT_THRESHOLDS = {
  mesoMinRank: 5,
  cellMinDbz: 55,
  forecastMinDbz: 50,
  lightningMinStrikes: 1,
  radarDownMinMinutes: 30,
  radiusKm: 30,
  minIntervalS: 1800,
  dailyCap: 20,
} as const

/**
 * Configuración por disparador dentro de una regla. Cada uno se apaga por
 * separado: quien solo quiere saber de tornados no quiere saber de rayos.
 *
 * `.prefault({})` y no `.default({})`: `default` exige el tipo de SALIDA
 * completo (obligaría a repetir cada umbral en el literal, duplicando la
 * tabla de arriba), mientras que `prefault` toma el tipo de ENTRADA y lo pasa
 * por el parseo, así que `{}` se rellena con los defaults de cada campo. Los
 * umbrales quedan declarados UNA vez.
 */
export const zAlertTriggerConfig = z.object({
  tvs: z.object({
    enabled: z.boolean().default(true),
    /**
     * El tornado se salta las horas de silencio salvo que se pida lo contrario:
     * es el aviso que se quiere aunque despierte, pero no en una zona que se
     * sigue por trabajo y donde uno no vive.
     */
    ignoreQuiet: z.boolean().default(true),
  }).prefault({}),
  meso: z.object({
    enabled: z.boolean().default(false),
    minRank: z.number().int().min(1).max(10).default(DEFAULT_ALERT_THRESHOLDS.mesoMinRank),
  }).prefault({}),
  cellDbz: z.object({
    enabled: z.boolean().default(false),
    minDbz: z.number().min(5).max(75).default(DEFAULT_ALERT_THRESHOLDS.cellMinDbz),
  }).prefault({}),
  forecastEntry: z.object({
    enabled: z.boolean().default(false),
    minDbz: z.number().min(5).max(75).default(DEFAULT_ALERT_THRESHOLDS.forecastMinDbz),
  }).prefault({}),
  lightning: z.object({
    enabled: z.boolean().default(false),
    minStrikes: z.number().int().min(1).default(DEFAULT_ALERT_THRESHOLDS.lightningMinStrikes),
  }).prefault({}),
  radarDown: z.object({
    enabled: z.boolean().default(false),
    minMinutes: z.number().int().min(5).default(DEFAULT_ALERT_THRESHOLDS.radarDownMinMinutes),
  }).prefault({}),
})
export type AlertTriggerConfig = z.infer<typeof zAlertTriggerConfig>

/**
 * Horas de silencio, en MINUTOS DEL DÍA y en la zona horaria de la regla.
 * Cruzar la medianoche es el caso normal (22:00 → 07:00), así que
 * `from > to` significa «el intervalo envuelve», no un error.
 */
export const zQuietHours = z.object({
  fromMinute: z.number().int().min(0).max(1439),
  toMinute: z.number().int().min(0).max(1439),
  /** Zona IANA, p. ej. `America/Havana`. Sin ella se interpreta en UTC. */
  tz: z.string().max(64).default('UTC'),
})
export type QuietHours = z.infer<typeof zQuietHours>

/**
 * 3 decimales, unos 100 m: la política de privacidad lo promete, así que se
 * aplica también en el servidor y no solo en el formulario.
 */
const coarse = (n: number): number => Math.round(n * 1000) / 1000

/** Lo que el cliente manda al crear o editar una regla. */
export const zAlertRuleInput = z.object({
  name: z.string().min(1).max(80),
  enabled: z.boolean().default(true),
  scope: zAlertScope,
  /** Obligatorio con `scope: 'site'`; con `point` acota a ese radar si se da. */
  siteId: z.string().regex(/^[A-Z0-9]{3}$/).optional().nullable(),
  lat: z.number().min(-90).max(90).transform(coarse).optional().nullable(),
  lon: z.number().min(-180).max(180).transform(coarse).optional().nullable(),
  radiusKm: z.number().min(1).max(460).default(DEFAULT_ALERT_THRESHOLDS.radiusKm),
  triggers: zAlertTriggerConfig.prefault({}),
  quietHours: zQuietHours.optional().nullable(),
  minIntervalS: z.number().int().min(0).default(DEFAULT_ALERT_THRESHOLDS.minIntervalS),
  dailyCap: z.number().int().min(1).default(DEFAULT_ALERT_THRESHOLDS.dailyCap),
})
  // Una regla `point` sin coordenadas no se puede evaluar y una `site` sin
  // radar tampoco: se rechaza en el borde, no en el motor.
  .refine(
    r => r.scope !== 'point' || (typeof r.lat === 'number' && typeof r.lon === 'number'),
    { message: 'Una regla de tipo «point» necesita lat y lon', path: ['lat'] },
  )
  .refine(
    r => r.scope !== 'site' || typeof r.siteId === 'string',
    { message: 'Una regla de tipo «site» necesita siteId', path: ['siteId'] },
  )
export type AlertRuleInput = z.infer<typeof zAlertRuleInput>

/** Una regla tal como sale de la base. */
export interface AlertRule extends Omit<AlertRuleInput, 'triggers'> {
  id: string
  endpointHash: string
  triggers: AlertTriggerConfig
}

/**
 * Lo que un disparador produce antes de convertirse en notificación. Sigue
 * siendo dato, no texto: la redacción depende del idioma del dispositivo y se
 * hace al enviar.
 */
export interface AlertHit {
  trigger: AlertTrigger
  /** Clave de deduplicación dentro de (regla, disparador, volumen). */
  subjectKey: string
  siteId: string
  volTime: string
  /** Deep link del contrato de URL (decisión 23) al volumen y la celda. */
  url: string
  /** Para redactar: distancia, dBZ, ETA… Todo opcional y todo numérico. */
  facts: Record<string, number | string | null>
}
