// El feed del evaluador contra el SQL real (schema de Postgres traducido a
// SQLite por tests/helpers/pg-sqlite.ts, mismo arnés que la suite dual del
// DAL). Lo que importa aquí es el ORDEN: por `created_at` y no por
// `vol_time`, que es lo que evita saltarse un volumen entrado tarde.
import { describe, expect, it } from 'vitest'
import type { LightningBucketRow } from '../../shared/contract'
import lightning from '../../server/dal/fixtures/lightning.json'
import { AlertsFeedLiveDal } from '../../server/dal/alerts-feed'
import { asPg, createSeededDb } from '../helpers/pg-sqlite'
import phenomena from '../../server/dal/fixtures/phenomena.json'

const feed = (): AlertsFeedLiveDal => new AlertsFeedLiveDal(asPg(createSeededDb()))

const createdAts = (): string[] =>
  (phenomena as Array<{ created_at: string }>).map(r => r.created_at).sort()

describe('AlertsFeedLiveDal — rayos', () => {
  it('solo cubos con descargas, de los sitios pedidos y desde la hora dada', async () => {
    const since = '2026-07-11T06:20:00'
    const rows = await feed().listLightningSince(['AMX'], since)
    const wanted = (lightning as LightningBucketRow[])
      .filter(b => b.site_id === 'AMX' && b.strike_count > 0 && b.bucket_start >= since)
    expect(wanted.length).toBeGreaterThan(0)
    expect(rows.map(r => r.r2_key)).toEqual(wanted.map(b => b.r2_key).sort().reverse())
    expect(await feed().listLightningSince([], since)).toEqual([])
  })
})

describe('AlertsFeedLiveDal', () => {
  it('sin cursor devuelve vacío: el primer arranque no reproduce el histórico', async () => {
    expect(await feed().listPhenomenaSince(null, 100)).toEqual([])
  })

  it('devuelve solo lo posterior al cursor, en orden de ingesta', async () => {
    const all = createdAts()
    const mid = all[Math.floor(all.length / 2)]!

    const rows = await feed().listPhenomenaSince(mid, 1000)

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(r => r.created_at > mid)).toBe(true)
    const times = rows.map(r => r.created_at)
    expect(times).toEqual([...times].sort())
  })

  it('respeta el límite', async () => {
    const rows = await feed().listPhenomenaSince(createdAts()[0]!, 5)
    expect(rows.length).toBeLessThanOrEqual(5)
  })

  it('parsea `attrs` como objeto, no como string', async () => {
    const rows = await feed().listPhenomenaSince(createdAts()[0]!, 5)
    expect(typeof rows[0]!.attrs).toBe('object')
  })

  it('latestPhenomenonCreatedAt da el máximo de la tabla', async () => {
    const all = createdAts()
    expect(await feed().latestPhenomenonCreatedAt()).toBe(all.at(-1))
  })

  it('un cursor en el máximo no devuelve nada', async () => {
    const max = createdAts().at(-1)!
    expect(await feed().listPhenomenaSince(max, 100)).toEqual([])
  })
})
