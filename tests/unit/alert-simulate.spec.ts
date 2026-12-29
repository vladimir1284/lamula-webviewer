import { describe, expect, it } from 'vitest'
import type { AlertRule, AlertRuleInput, Radar } from '#shared/contract'
import { ALERT_TRIGGERS, zAlertRuleInput, zDeliveryTestInput, zSimulationInput } from '#shared/contract'
import { simulate } from '~/server/alerts/simulate'
import { asTest, checkTargets } from '~/server/alerts/testing'
import radars from '~/server/dal/fixtures/radars.json'

const NOW = new Date('2026-12-29T03:00:00.000Z')
const RADARS = radars as unknown as Radar[]
const BYX = RADARS.find(r => r.site_id === 'BYX')!

const ALL_ON = {
  tvs: { enabled: true },
  meso: { enabled: true },
  cellDbz: { enabled: true },
  forecastEntry: { enabled: true },
  lightning: { enabled: true },
  radarDown: { enabled: true },
}

const rule = (over: Record<string, unknown> = {}): AlertRule => ({
  ...zAlertRuleInput.parse({
    name: 'Casa',
    scope: 'point',
    lat: BYX.lat + 0.5,
    lon: BYX.lon,
    triggers: ALL_ON,
    ...over,
  }) as AlertRuleInput & Pick<AlertRule, 'triggers'>,
  id: '1',
  endpointHash: 'h',
})

const run = (r: AlertRule, over: Record<string, unknown> = {}, cell: { cellId: string, volTime: string } | null = null) =>
  simulate(r, zSimulationInput.parse({ ruleId: '1', trigger: 'cell_dbz', ...over }), {
    radars: RADARS,
    now: NOW,
    latestCell: async () => cell,
  })

describe('simulate', () => {
  it.each(ALERT_TRIGGERS)('sin ajustes, %s dispara justo con lo que pide la regla', async (trigger) => {
    expect(await run(rule(), { trigger })).toMatchObject({ fired: true, hit: { trigger } })
  })

  it.each(ALERT_TRIGGERS.filter(t => t !== 'forecast_entry' && t !== 'lightning'))('%s dispara también en reglas de radar completo', async (trigger) => {
    const r = rule({ scope: 'site', siteId: 'BYX', lat: null, lon: null })
    expect(await run(r, { trigger })).toMatchObject({ fired: true, siteId: 'BYX' })
  })

  it('los umbrales son los de la regla: un dBZ por debajo no dispara', async () => {
    const r = rule({ triggers: { cellDbz: { enabled: true, minDbz: 60 } } })
    expect(await run(r, { dbz: 59 })).toEqual({ fired: false, reason: 'not_matched' })
    expect(await run(r, { dbz: 60 })).toMatchObject({ fired: true, hit: { facts: { dbz: 60 } } })
  })

  it('una celda fuera del radio no dispara', async () => {
    expect(await run(rule({ radiusKm: 30 }), { distanceKm: 31 })).toEqual({ fired: false, reason: 'not_matched' })
    expect(await run(rule({ radiusKm: 30 }), { distanceKm: 29 })).toMatchObject({ fired: true })
  })

  it('dice por qué no dispara', async () => {
    expect(await run(rule({ enabled: false }))).toEqual({ fired: false, reason: 'rule_disabled' })
    expect(await run(rule({ triggers: {} }))).toEqual({ fired: false, reason: 'trigger_disabled' })
    expect(await run(rule({ quietHours: { fromMinute: 0, toMinute: 1439, tz: 'UTC' } })))
      .toEqual({ fired: false, reason: 'quiet_hours' })
    // El tornado se salta el silencio, igual que en el motor.
    expect(await run(rule({ quietHours: { fromMinute: 0, toMinute: 1439, tz: 'UTC' } }), { trigger: 'tvs' }))
      .toMatchObject({ fired: true })
    expect(await run(rule({ lat: -45, lon: 100 }))).toEqual({ fired: false, reason: 'no_radar' })
  })

  it('rayos: cumple justo el mínimo, dentro del radio', async () => {
    const r = rule({ triggers: { lightning: { enabled: true, minStrikes: 3 } } })
    expect(await run(r, { trigger: 'lightning' })).toMatchObject({ fired: true, hit: { facts: { strikes: 3 } } })
    expect(await run(r, { trigger: 'lightning', distanceKm: 200 })).toEqual({ fired: false, reason: 'not_matched' })
  })

  it('enlaza a una celda real si la hay, y si no al último volumen del radar', async () => {
    expect(await run(rule(), {}, { cellId: 'K7', volTime: '2026-12-28T15:07:50' }))
      .toMatchObject({ hit: { cellId: 'K7' }, volTime: '2026-12-28T15:07:50' })
    expect(await run(rule())).toMatchObject({ hit: { cellId: null }, siteId: 'BYX', volTime: BYX.last_seen_at })
  })
})

describe('política de los envíos de prueba', () => {
  const device = (endpointHash: string, isTester: boolean) => ({
    endpointHash, isTester, platform: 'web' as const, locale: null, userAgent: null, createdAt: '', lastOkAt: null, failCount: 0, label: null,
  })
  const devices = [device('a', true), device('b', false)]

  it('el título siempre dice que es una prueba, en el idioma del dispositivo', () => {
    const payload = { title: 'Firma de tornado', body: 'x', url: '/', tag: 'tvs:BYX:1' }
    expect(asTest(payload, 'es')).toMatchObject({ title: 'PRUEBA · Firma de tornado', tag: 'test' })
    expect(asTest(payload, 'en-US').title).toBe('TEST · Firma de tornado')
  })

  it('solo testers, y todo o nada', () => {
    expect(checkTargets(['a'], devices, 0)).toEqual({ ok: true })
    for (const hashes of [[], ['b'], ['a', 'b'], ['jamas']]) {
      expect(checkTargets(hashes, devices, 0)).toEqual({ ok: false, reason: 'not_tester' })
    }
  })

  it('tope por hora', () => {
    expect(checkTargets(['a'], devices, 59)).toEqual({ ok: true })
    expect(checkTargets(['a'], devices, 60)).toEqual({ ok: false, reason: 'hourly_limit' })
  })

  it('el contrato rechaza sin destinatario, más de 10 y enlaces a otro origen', () => {
    const hash = 'a'.repeat(64)
    const ok = { endpointHashes: [hash], title: 't', body: 'b' }
    expect(zDeliveryTestInput.safeParse(ok).success).toBe(true)
    expect(zDeliveryTestInput.safeParse({ ...ok, url: '/en/BYX/153?layers=cells' }).success).toBe(true)
    expect(zDeliveryTestInput.safeParse({ title: 't', body: 'b' }).success).toBe(false)
    expect(zDeliveryTestInput.safeParse({ ...ok, endpointHashes: [] }).success).toBe(false)
    expect(zDeliveryTestInput.safeParse({ ...ok, endpointHashes: Array.from({ length: 11 }, () => hash) }).success).toBe(false)
    for (const url of ['https://malo.example', '//malo.example', '/\\malo.example', '/\t/malo.example', '/\n/malo.example', 'javascript:x']) {
      expect(zDeliveryTestInput.safeParse({ ...ok, url }).success).toBe(false)
    }
  })

  it('un disparador inventado se rechaza', () => {
    expect(zSimulationInput.safeParse({ ruleId: '1', trigger: 'granizo' }).success).toBe(false)
  })
})
