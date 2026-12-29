// Latido del evaluador: el último tick COMPLETADO, en `viewer.alert_cursor`.
//
// Un tick que no corre no deja rastro en ningún sitio, y desde fuera un motor
// parado es idéntico a un día sin tormentas. El latido los distingue.
import type { AlertsDal } from '../dal/alerts-types'
import type { TickReport } from './engine'

export const HEARTBEAT_CURSOR = 'engine_heartbeat'

/** Más de esto sin un tick completado = motor parado (el tick es cada 30 s). */
export const HEARTBEAT_STALE_S = 180

export interface Heartbeat {
  at: string
  report: TickReport
}

export async function writeHeartbeat(
  dal: Pick<AlertsDal, 'setCursor'>,
  report: TickReport,
  now: Date,
): Promise<void> {
  const at = now.toISOString()
  await dal.setCursor(HEARTBEAT_CURSOR, JSON.stringify({ at, report } satisfies Heartbeat), at)
}

/** Null si nunca hubo latido o si lo guardado no se entiende. */
export async function readHeartbeat(dal: Pick<AlertsDal, 'getCursor'>): Promise<Heartbeat | null> {
  const raw = await dal.getCursor(HEARTBEAT_CURSOR)
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Heartbeat>
    return typeof value.at === 'string' && value.report ? value as Heartbeat : null
  }
  catch {
    return null
  }
}

export function isHeartbeatStale(beat: Heartbeat | null, now: Date): boolean {
  return !beat || now.getTime() - Date.parse(beat.at) > HEARTBEAT_STALE_S * 1000
}
