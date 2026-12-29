import { describe, expect, it } from 'vitest'
import type { TickReport } from '~/server/alerts/engine'
import { HEARTBEAT_CURSOR, HEARTBEAT_STALE_S, isHeartbeatStale, readHeartbeat, writeHeartbeat } from '~/server/alerts/heartbeat'
import { AlertsMemoryDal } from '~/server/dal/alerts-memory'

const NOW = new Date('2026-12-29T01:00:00.000Z')
const REPORT: TickReport = {
  rows: 3,
  notified: 1,
  skipped: { quiet: 0, interval: 0, cap: 0, duplicate: 0, noDevice: 0 },
  errors: 0,
  cursor: 'x',
  seeded: false,
}

describe('latido del evaluador', () => {
  it('se lee lo que se escribió', async () => {
    const dal = new AlertsMemoryDal()
    await writeHeartbeat(dal, REPORT, NOW)
    expect(await readHeartbeat(dal)).toEqual({ at: NOW.toISOString(), report: REPORT })
  })

  it('sin latido o ilegible es null, y null cuenta como parado', async () => {
    const dal = new AlertsMemoryDal()
    expect(await readHeartbeat(dal)).toBeNull()
    await dal.setCursor(HEARTBEAT_CURSOR, '{roto', NOW.toISOString())
    expect(await readHeartbeat(dal)).toBeNull()
    expect(isHeartbeatStale(null, NOW)).toBe(true)
  })

  it('envejece pasado el umbral, no antes', () => {
    const beat = { at: NOW.toISOString(), report: REPORT }
    const after = (s: number) => new Date(NOW.getTime() + s * 1000)
    expect(isHeartbeatStale(beat, after(HEARTBEAT_STALE_S))).toBe(false)
    expect(isHeartbeatStale(beat, after(HEARTBEAT_STALE_S + 1))).toBe(true)
  })
})
