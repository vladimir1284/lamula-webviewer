// Contrato del panel de avisos (`/admin/alerts`). Lo que NO sale del servidor:
// el `endpoint` (es una credencial portadora) y las coordenadas de las reglas
// de punto (es donde vive alguien; para depurar basta el radio y el radar).
import { z } from 'zod'
import type { AlertScope, AlertTrigger, PushPlatform } from './alerts'
import { zAlertTrigger } from './alerts'

/** Cuántos caracteres del hash identifican un dispositivo de viva voz. */
export const DEVICE_CODE_LEN = 8
export const deviceCode = (endpointHash: string): string => endpointHash.slice(0, DEVICE_CODE_LEN)

export const MAX_TEST_RECIPIENTS = 10
/** Envíos de prueba por hora, sumando todos los destinatarios. */
export const MAX_TESTS_PER_HOUR = 60

const zEndpointHash = z.string().regex(/^[0-9a-f]{64}$/)

export const zTesterInput = z.object({
  isTester: z.boolean(),
  label: z.string().trim().max(60).nullable().default(null),
})

/** Prueba de entrega: texto libre, sin pasar por ninguna regla. */
export const zDeliveryTestInput = z.object({
  // Sin valor por defecto a propósito: omitirlo enviaba a TODOS.
  endpointHashes: z.array(zEndpointHash).min(1).max(MAX_TEST_RECIPIENTS),
  title: z.string().trim().min(1).max(100),
  body: z.string().trim().min(1).max(300),
  // Ruta propia. `//host` y `/\host` los resuelve el navegador a otro origen, y
  // `/<tab>/host` también: descarta los tabuladores antes de interpretarla.
  url: z.string().max(500).regex(/^\/(?!\/)[^\s\\]*$/).default('/'),
})

/** El de rayos no se ofrece: el motor todavía no lo evalúa (A1.3b). */
export const SIMULATED_TRIGGERS = ['tvs', 'meso', 'cell_dbz', 'forecast_entry', 'radar_down'] as const

export const zSimulationInput = z.object({
  ruleId: z.string().regex(/^\d{1,19}$/),
  trigger: zAlertTrigger.exclude(['lightning']),
  /** Vacíos = justo lo que pide la regla. Sirven para probar que NO dispara. */
  dbz: z.number().min(5).max(80).nullable().default(null),
  rank: z.number().int().min(1).max(25).nullable().default(null),
  distanceKm: z.number().min(0).max(460).nullable().default(null),
})
export type SimulationInput = z.infer<typeof zSimulationInput>

export const SIMULATION_BLOCKS = [
  'rule_disabled',
  'trigger_disabled',
  'quiet_hours',
  'no_radar',
  'not_matched',
] as const
/** Por qué una tormenta simulada no generó aviso. */
export type SimulationBlock = (typeof SIMULATION_BLOCKS)[number]

export interface TestResult {
  endpointHash: string
  ok: boolean
  statusCode: number | null
  error: string | null
}

export type SimulationResult =
  | { fired: false, reason: SimulationBlock }
  | { fired: true, title: string, body: string, url: string, result: TestResult }

export interface AdminDevice {
  endpointHash: string
  platform: PushPlatform
  locale: string | null
  userAgent: string | null
  createdAt: string
  lastOkAt: string | null
  failCount: number
  isTester: boolean
  label: string | null
}

export interface AdminRule {
  id: string
  endpointHash: string
  name: string
  enabled: boolean
  scope: AlertScope
  siteId: string | null
  radiusKm: number
  triggers: AlertTrigger[]
}

export interface AdminDelivery {
  id: string
  /** `rule` = aviso real; el resto, pruebas. */
  mode: 'rule' | 'delivery' | 'simulation'
  endpointHash: string
  title: string
  httpStatus: number | null
  error: string | null
  sentAt: string
}

export interface AdminAlertsOverview {
  engine: {
    /** Null si nunca completó un tick. */
    lastTickAt: string | null
    stale: boolean
    errors: number
  }
  canSend: boolean
  devices: AdminDevice[]
  rules: AdminRule[]
  deliveries: AdminDelivery[]
}
