// Contra un Postgres REAL. El arnés de SQLite no tiene conexiones ni advisory
// locks, así que no puede ver el fallo que motivó este fichero: tomar el lock en
// una conexión del pool y soltarlo en otra.
//
// Necesita TEST_PG_HOST (y opcionalmente PORT/USER/PASSWORD/DATABASE) apuntando
// a una base DESECHABLE: el schema `viewer` se borra y se recrea.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { zAlertRuleInput } from '#shared/contract'
import { withAdvisoryLock } from '~/server/alerts/lock'
import { AlertsLiveDal } from '~/server/dal/alerts-live'
import { getPgClient } from '~/server/dal/pg'

const KEY = 424_242
const database = process.env.TEST_PG_DATABASE ?? 'viewer_test'
if (!database.includes('test')) throw new Error(`TEST_PG_DATABASE=${database}: el nombre debe llevar «test», esta suite borra el schema viewer`)

const config = {
  host: process.env.TEST_PG_HOST ?? '127.0.0.1',
  port: Number(process.env.TEST_PG_PORT ?? 5432),
  database,
  username: process.env.TEST_PG_USER ?? 'postgres',
  password: process.env.TEST_PG_PASSWORD ?? 'postgres',
}
// Otra entrada del host = otro pool, que hace de segundo proceso.
const db = getPgClient(config)
const other = getPgClient({ ...config, host: config.host === '127.0.0.1' ? 'localhost' : config.host })

const heldLocks = async (): Promise<number> => {
  const [row] = await db.query<{ n: string }>(
    `SELECT count(*) AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = $1`, [KEY])
  return Number(row!.n)
}

beforeAll(async () => {
  await db.query('DROP SCHEMA IF EXISTS viewer CASCADE')
  const dir = join(process.cwd(), 'db/viewer_migrations')
  const sql = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(join(dir, f), 'utf8')).join('\n')
  await db.query(sql)
  // Se aplica en cada arranque: la segunda pasada tiene que ser inocua.
  await db.query(sql)
})

describe('withAdvisoryLock', () => {
  it('50 ticks seguidos con el pool ocupado: ninguno se salta y no queda lock', async () => {
    let ran = 0
    for (let i = 0; i < 50; i++) {
      const result = await withAdvisoryLock(db, KEY, async () => {
        // Consultas simultáneas para que el pool rote de conexión.
        await Promise.all(Array.from({ length: 4 }, () => db.query('SELECT 1')))
        ran++
      })
      expect(result.acquired).toBe(true)
    }
    expect(ran).toBe(50)
    expect(await heldLocks()).toBe(0)
  })

  it('mientras uno trabaja, el otro sale sin ejecutar', async () => {
    let second = false
    await withAdvisoryLock(db, KEY, async () => {
      const result = await withAdvisoryLock(other, KEY, async () => { second = true })
      expect(result.acquired).toBe(false)
    })
    expect(second).toBe(false)
    expect((await withAdvisoryLock(other, KEY, async () => 1)).acquired).toBe(true)
  })

  it('si el tick lanza, el lock se suelta igual', async () => {
    await expect(withAdvisoryLock(db, KEY, async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(await heldLocks()).toBe(0)
  })
})

describe('caducar y heredar reglas', () => {
  const dal = new AlertsLiveDal(db)
  const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' }, platform: 'web' as const })
  const rule = zAlertRuleInput.parse({ name: 'Casa', scope: 'point', lat: 25, lon: -80 })

  beforeEach(async () => { await db.query('DELETE FROM viewer.push_devices') })

  it('las reglas sobreviven al 410 y pasan al endpoint nuevo', async () => {
    await dal.upsertDevice('viejo', sub('https://push.example/viejo'))
    const { id } = await dal.createRule('viejo', rule)
    await dal.markDeviceGone('viejo', new Date().toISOString())
    expect(await dal.listEnabledRules()).toEqual([])

    await dal.upsertDevice('nuevo', sub('https://push.example/nuevo'))
    expect(await dal.inheritRules('viejo', 'nuevo')).toBe(1)
    expect((await dal.listEnabledRules()).map(r => [r.id, r.endpointHash])).toEqual([[id, 'nuevo']])
  })

  it('la purga compara instantes, no textos', async () => {
    await dal.upsertDevice('a', sub('https://push.example/a'))
    await dal.markDeviceGone('a', '2026-09-01T00:00:00.000Z')
    expect(await dal.purgeGoneDevices('2026-08-31T23:59:59.000Z')).toBe(0)
    expect(await dal.purgeGoneDevices('2026-09-01T00:00:01.000Z')).toBe(1)
  })

  it('las consultas del panel funcionan con los tipos de Postgres', async () => {
    await dal.upsertDevice('a', sub('https://push.example/a'))
    const { id } = await dal.createRule('a', rule)
    await dal.setTester('a', true, 'Mesa')
    const event = await dal.claimEvent(id, {
      trigger: 'cell_dbz', subjectKey: 'BYX:A0', siteId: 'BYX', volTime: '2026-12-29T01:00:00', url: '/', facts: {},
    }, '2026-12-29T01:00:00.000Z')
    await dal.recordDelivery(event!.id, 'a', { httpStatus: 201, error: null })
    await dal.recordTest({ endpointHash: 'a', mode: 'delivery', title: 'x', httpStatus: 201, error: null, sentAt: '2026-12-29T02:00:00.000Z' })

    expect(await dal.listAdminDevices()).toMatchObject([{ isTester: true, label: 'Mesa', createdAt: expect.stringMatching(/Z$/) }])
    expect((await dal.listRecentDeliveries(5)).map(d => [d.mode, d.sentAt])).toEqual([
      ['delivery', '2026-12-29T02:00:00.000Z'],
      ['rule', '2026-12-29T01:00:00.000Z'],
    ])
    expect(await dal.countTestsSince('2026-12-29T01:30:00.000Z')).toBe(1)

    await dal.upsertDevice('b', sub('https://push.example/b'))
    await dal.inheritRules('a', 'b')
    expect(await dal.listAdminDevices()).toMatchObject([{ endpointHash: 'b', isTester: true, label: 'Mesa' }])
  })
})
