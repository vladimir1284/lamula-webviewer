// Envío de pruebas desde el panel: comprobar, marcar, enviar y registrar.
import type { H3Event } from 'h3'
import type { PushPayload, TestResult } from '#shared/contract'
import { asTest, checkTargets } from '../alerts/testing'
import type { AlertsDal } from '../dal/alerts-types'
import { type VapidConfig, resolveVapid, sendPushTo } from './push'

const HOUR_MS = 3_600_000

export function requireVapid(event: H3Event): VapidConfig {
  const vapid = resolveVapid(useRuntimeConfig(event))
  if (!vapid) {
    throw createError({
      statusCode: 503,
      statusMessage: 'VAPID no configurado (NUXT_VAPID_PUBLIC_KEY / NUXT_VAPID_PRIVATE_KEY)',
    })
  }
  return vapid
}

/** 403 si alguno no es tester; 429 si se pasa del tope por hora. */
export async function requireTesters(dal: AlertsDal, hashes: string[]): Promise<void> {
  const [devices, sent] = await Promise.all([
    dal.listAdminDevices(),
    dal.countTestsSince(new Date(Date.now() - HOUR_MS).toISOString()),
  ])
  const check = checkTargets(hashes, devices, sent)
  if (check.ok) return
  throw check.reason === 'not_tester'
    ? createError({ statusCode: 403, statusMessage: 'Solo se envían pruebas a dispositivos marcados como tester' })
    : createError({ statusCode: 429, statusMessage: 'Tope de pruebas por hora alcanzado' })
}

export async function sendTest(
  dal: AlertsDal,
  endpointHash: string,
  mode: 'delivery' | 'simulation',
  payload: PushPayload | ((locale: string | null) => PushPayload),
  vapid: VapidConfig,
): Promise<{ payload: PushPayload, result: TestResult } | null> {
  const device = await dal.getDevice(endpointHash)
  if (!device) return null

  const marked = asTest(typeof payload === 'function' ? payload(device.locale) : payload, device.locale)
  const sent = await sendPushTo(dal, device, marked, vapid)
  const error = sent.ok ? null : sent.error
  await dal.recordTest({
    endpointHash,
    mode,
    title: marked.title,
    httpStatus: sent.statusCode,
    error,
    sentAt: new Date().toISOString(),
  })
  return { payload: marked, result: { endpointHash, ok: sent.ok, statusCode: sent.statusCode, error } }
}
