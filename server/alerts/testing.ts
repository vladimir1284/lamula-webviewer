// Política de los avisos de prueba. Pura: las rutas la traducen a HTTP.
import { MAX_TESTS_PER_HOUR, type AdminDevice, type PushPayload } from '#shared/contract'
import { catalogFor } from './text'

/**
 * Marca un aviso como prueba. Todo envío del panel pasa por aquí: un falso
 * aviso de tornado que no diga que es falso es un peligro real, así que no
 * depende de quién lo escribe.
 */
export function asTest(payload: PushPayload, locale: string | null | undefined): PushPayload {
  return {
    ...payload,
    title: `${catalogFor(locale).alerts.notify.testPrefix} · ${payload.title}`,
    // Propio, para no pisar en la bandeja el aviso real del mismo sujeto.
    tag: 'test',
  }
}

export type TargetsCheck =
  | { ok: true }
  | { ok: false, reason: 'not_tester' | 'hourly_limit' }

export function checkTargets(
  hashes: string[],
  devices: AdminDevice[],
  sentLastHour: number,
): TargetsCheck {
  const testers = new Set(devices.filter(d => d.isTester).map(d => d.endpointHash))
  // Todo o nada: enviar a los válidos escondería que uno de la lista no lo es.
  if (hashes.length === 0 || !hashes.every(h => testers.has(h))) return { ok: false, reason: 'not_tester' }
  if (sentLastHour + hashes.length > MAX_TESTS_PER_HOUR) return { ok: false, reason: 'hourly_limit' }
  return { ok: true }
}
