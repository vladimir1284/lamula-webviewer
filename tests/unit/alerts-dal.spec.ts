import { beforeEach, describe, expect, it } from 'vitest'
import type { z } from 'zod'
import type { AlertHit, AlertRuleInput, PushSubscriptionInput } from '#shared/contract'
import { DEFAULT_ALERT_THRESHOLDS, zAlertRuleInput } from '#shared/contract'
import { AlertsLiveDal } from '~/server/dal/alerts-live'
import { AlertsMemoryDal } from '~/server/dal/alerts-memory'
import type { AlertsDal } from '~/server/dal/alerts-types'
import { asPg, createContractDb } from '../helpers/pg-sqlite'

const input = (over: Partial<PushSubscriptionInput> = {}): PushSubscriptionInput => ({
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'BPubKey', auth: 'AuthSecret' },
  platform: 'web',
  locale: 'es',
  ...over,
})

describe('AlertsDal: paridad live vs memoria', () => {
  let dals: AlertsDal[]

  beforeEach(() => {
    dals = [new AlertsLiveDal(asPg(createContractDb())), new AlertsMemoryDal()]
  })

  it('da de alta, lee y da de baja un dispositivo', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash1', input(), 'Mozilla/5.0')

      const device = await dal.getDevice('hash1')
      expect(device).not.toBeNull()
      expect(device!.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc123')
      expect(device!.p256dh).toBe('BPubKey')
      expect(device!.auth).toBe('AuthSecret')
      expect(device!.platform).toBe('web')
      expect(device!.locale).toBe('es')

      expect(await dal.listDevices()).toHaveLength(1)

      await dal.removeDevice('hash1')
      expect(await dal.getDevice('hash1')).toBeNull()
      expect(await dal.listDevices()).toHaveLength(0)
    }
  })

  it('un dispositivo caducado desaparece sin perder sus reglas, y volver lo revive', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash1', input())
      await dal.createRule('hash1', zAlertRuleInput.parse({ name: 'Casa', scope: 'site', siteId: 'BYX' }))
      await dal.markDeviceGone('hash1', '2026-12-01T00:00:00.000Z')

      expect(await dal.getDevice('hash1')).toBeNull()
      expect(await dal.listDevices()).toHaveLength(0)
      expect(await dal.listEnabledRules()).toHaveLength(0)

      await dal.upsertDevice('hash1', input())
      expect(await dal.getDevice('hash1')).not.toBeNull()
      expect(await dal.listEnabledRules()).toHaveLength(1)
    }
  })

  it('el endpoint nuevo hereda las reglas y el viejo desaparece', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('viejo', input())
      const { id } = await dal.createRule('viejo', zAlertRuleInput.parse({ name: 'Casa', scope: 'site', siteId: 'BYX' }))
      await dal.markDeviceGone('viejo', '2026-12-01T00:00:00.000Z')
      await dal.upsertDevice('nuevo', input({ endpoint: 'https://push.example/nuevo' }))

      expect(await dal.inheritRules('viejo', 'nuevo')).toBe(1)
      expect((await dal.listRulesByDevice('nuevo')).map(r => r.id)).toEqual([id])
      expect(await dal.listRulesByDevice('viejo')).toEqual([])
      // Sin origen, o consigo mismo, no toca nada.
      expect(await dal.inheritRules('jamas', 'nuevo')).toBe(0)
      expect(await dal.inheritRules('nuevo', 'nuevo')).toBe(0)
      expect(await dal.getDevice('nuevo')).not.toBeNull()
    }
  })

  it('la marca de tester se guarda, se hereda y no sobrevive a la baja', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('viejo', input(), 'Mozilla/5.0')
      expect(await dal.listAdminDevices()).toMatchObject([
        { endpointHash: 'viejo', isTester: false, label: null, userAgent: 'Mozilla/5.0', failCount: 0, lastOkAt: null },
      ])
      // El endpoint es una credencial: no puede salir hacia el panel.
      expect(JSON.stringify(await dal.listAdminDevices())).not.toContain('fcm.googleapis.com')

      expect(await dal.setTester('viejo', true, 'Pixel de Ana')).toBe(true)
      expect(await dal.setTester('jamas', true, null)).toBe(false)

      await dal.upsertDevice('nuevo', input())
      await dal.inheritRules('viejo', 'nuevo')
      expect(await dal.listAdminDevices()).toMatchObject([
        { endpointHash: 'nuevo', isTester: true, label: 'Pixel de Ana' },
      ])

      await dal.removeDevice('nuevo')
      await dal.upsertDevice('nuevo', input())
      expect(await dal.listAdminDevices()).toMatchObject([{ isTester: false, label: null }])
    }
  })

  it('heredar de quien no es tester no quita la marca propia', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('viejo', input())
      await dal.upsertDevice('nuevo', input())
      await dal.setTester('nuevo', true, 'Mesa')
      await dal.inheritRules('viejo', 'nuevo')
      expect(await dal.listAdminDevices()).toMatchObject([{ isTester: true, label: 'Mesa' }])
    }
  })

  it('las pruebas salen en el historial sin tocar el libro mayor', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash1', input())
      const { id } = await dal.createRule('hash1', zAlertRuleInput.parse({ name: 'Casa', scope: 'site', siteId: 'BYX' }))
      const event = await dal.claimEvent(id, {
        trigger: 'cell_dbz', subjectKey: 'BYX:A0', siteId: 'BYX', volTime: '2026-12-29T01:00:00', url: '/', facts: {},
      }, '2026-12-29T01:00:00.000Z')
      await dal.recordDelivery(event!.id, 'hash1', { httpStatus: 201, error: null })
      await dal.recordTest({
        endpointHash: 'hash1', mode: 'simulation', title: 'PRUEBA · x', httpStatus: null, error: 'boom', sentAt: '2026-12-29T02:00:00.000Z',
      })

      expect(await dal.listRecentDeliveries(10)).toMatchObject([
        { mode: 'simulation', title: 'PRUEBA · x', error: 'boom', sentAt: '2026-12-29T02:00:00.000Z' },
        { mode: 'rule', title: 'Casa', httpStatus: 201, sentAt: '2026-12-29T01:00:00.000Z' },
      ])
      expect(await dal.listRecentDeliveries(1)).toHaveLength(1)
      expect(await dal.countEventsSince(id, '2026-01-01T00:00:00.000Z')).toBe(1)
      expect(await dal.countTestsSince('2026-12-29T01:30:00.000Z')).toBe(1)
      expect(await dal.countTestsSince('2026-12-29T02:30:00.000Z')).toBe(0)
    }
  })

  it('la purga solo borra caducados viejos', async () => {
    for (const dal of dals) {
      for (const h of ['vivo', 'reciente', 'antiguo']) await dal.upsertDevice(h, input())
      await dal.markDeviceGone('reciente', '2026-12-20T00:00:00.000Z')
      await dal.markDeviceGone('antiguo', '2026-09-01T00:00:00.000Z')

      expect(await dal.purgeGoneDevices('2026-10-01T00:00:00.000Z')).toBe(1)
      expect(await dal.getDevice('vivo')).not.toBeNull()
      await dal.upsertDevice('reciente', input())
      expect(await dal.listDevices()).toHaveLength(2)
    }
  })

  it('re-suscribirse actualiza la fila en vez de duplicarla', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash1', input())
      await dal.upsertDevice('hash1', input({ keys: { p256dh: 'NuevaPub', auth: 'NuevoAuth' } }))

      expect(await dal.listDevices()).toHaveLength(1)
      expect((await dal.getDevice('hash1'))!.p256dh).toBe('NuevaPub')
    }
  })

  it('un alta sin locale conserva el que ya había (COALESCE)', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash1', input({ locale: 'en' }))
      await dal.upsertDevice('hash1', input({ locale: null }))

      expect((await dal.getDevice('hash1'))!.locale).toBe('en')
    }
  })

  it('marcar ok o fallido sobre un dispositivo inexistente no lanza', async () => {
    for (const dal of dals) {
      await expect(dal.markDeviceOk('fantasma')).resolves.toBeUndefined()
      await expect(dal.markDeviceFailed('fantasma')).resolves.toBeUndefined()
    }
  })
})

describe('AlertsMemoryDal: contadores', () => {
  it('markDeviceFailed acumula y markDeviceOk reinicia', async () => {
    const dal = new AlertsMemoryDal()
    await dal.upsertDevice('hash1', input())

    await dal.markDeviceFailed('hash1')
    await dal.markDeviceFailed('hash1')
    expect(dal.failCount('hash1')).toBe(2)

    await dal.markDeviceOk('hash1')
    expect(dal.failCount('hash1')).toBe(0)
    expect(dal.lastOkAt('hash1')).not.toBeNull()
  })
})


// --- Fase A1: reglas, libro mayor y marca de agua ---

const DEVICE = 'hash1'

/**
 * Pasa por el schema para que los defaults sean los de producción, no los del
 * test. El override se tipa con `z.input` y no con la salida: la gracia es
 * poder mandar `{}` en `triggers` como lo haría un cliente.
 */
const rule = (over: Partial<z.input<typeof zAlertRuleInput>> = {}): AlertRuleInput =>
  zAlertRuleInput.parse({
    name: 'Casa',
    scope: 'point',
    lat: 25.61,
    lon: -80.41,
    triggers: { tvs: { enabled: true } },
    ...over,
  })

const hit = (over: Partial<AlertHit> = {}): AlertHit => ({
  trigger: 'tvs',
  subjectKey: 'BYX:M1',
  siteId: 'BYX',
  volTime: '2026-07-11T03:08:18',
  url: '/BYX/N0B/20260711T030818',
  facts: { distanceKm: 12.4 },
  ...over,
})

describe('AlertsDal A1: paridad live vs memoria', () => {
  let dals: AlertsDal[]

  beforeEach(async () => {
    dals = [new AlertsLiveDal(asPg(createContractDb())), new AlertsMemoryDal()]
    // La regla referencia al dispositivo por clave foránea.
    for (const dal of dals) await dal.upsertDevice(DEVICE, input())
  })

  it('crea, lista, edita y borra una regla', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      expect(id).toBeTruthy()

      const mine = await dal.listRulesByDevice(DEVICE)
      expect(mine).toHaveLength(1)
      expect(mine[0]!.name).toBe('Casa')
      expect(mine[0]!.scope).toBe('point')
      expect(mine[0]!.lat).toBeCloseTo(25.61, 5)
      expect(mine[0]!.radiusKm).toBe(DEFAULT_ALERT_THRESHOLDS.radiusKm)

      const now = new Date().toISOString()
      expect(await dal.updateRule(DEVICE, id, rule({ name: 'Finca' }), now)).toBe(true)
      expect((await dal.listRulesByDevice(DEVICE))[0]!.name).toBe('Finca')

      expect(await dal.deleteRule(DEVICE, id)).toBe(true)
      expect(await dal.listRulesByDevice(DEVICE)).toHaveLength(0)
    }
  })

  it('un dispositivo no puede editar ni borrar la regla de otro', async () => {
    for (const dal of dals) {
      await dal.upsertDevice('hash2', input({ endpoint: 'https://push.example/otro' }))
      const { id } = await dal.createRule(DEVICE, rule())
      const now = new Date().toISOString()

      expect(await dal.updateRule('hash2', id, rule({ name: 'Robada' }), now)).toBe(false)
      expect(await dal.deleteRule('hash2', id)).toBe(false)
      expect((await dal.listRulesByDevice(DEVICE))[0]!.name).toBe('Casa')
    }
  })

  it('listEnabledRules deja fuera las deshabilitadas', async () => {
    for (const dal of dals) {
      await dal.createRule(DEVICE, rule({ name: 'Activa' }))
      await dal.createRule(DEVICE, rule({ name: 'Apagada', enabled: false }))

      const enabled = await dal.listEnabledRules()
      expect(enabled.map(r => r.name)).toEqual(['Activa'])
    }
  })

  it('una regla guardada con triggers vacíos sale con los umbrales provisionales', async () => {
    for (const dal of dals) {
      await dal.createRule(DEVICE, rule({ triggers: {} }))

      const [stored] = await dal.listRulesByDevice(DEVICE)
      expect(stored!.triggers.cellDbz.minDbz).toBe(DEFAULT_ALERT_THRESHOLDS.cellMinDbz)
      expect(stored!.triggers.meso.minRank).toBe(DEFAULT_ALERT_THRESHOLDS.mesoMinRank)
      expect(stored!.triggers.radarDown.minMinutes)
        .toBe(DEFAULT_ALERT_THRESHOLDS.radarDownMinMinutes)
    }
  })

  it('guarda y recupera las horas de silencio, incluida la que cruza medianoche', async () => {
    for (const dal of dals) {
      await dal.createRule(DEVICE, rule({
        quietHours: { fromMinute: 1320, toMinute: 420, tz: 'America/Havana' },
      }))

      const [stored] = await dal.listRulesByDevice(DEVICE)
      expect(stored!.quietHours).toEqual({
        fromMinute: 1320,
        toMinute: 420,
        tz: 'America/Havana',
      })
    }
  })

  it('claimEvent deduplica: el segundo intento del mismo volumen no reclama nada', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      const firedAt = '2026-07-11T03:09:00.000Z'

      const first = await dal.claimEvent(id, hit(), firedAt)
      expect(first).not.toBeNull()

      const second = await dal.claimEvent(id, hit(), firedAt)
      expect(second).toBeNull()

      // Otro volumen de la misma celda SÍ se reclama: la tormenta sigue viva.
      const next = await dal.claimEvent(id, hit({ volTime: '2026-07-11T03:14:00' }), firedAt)
      expect(next).not.toBeNull()
    }
  })

  it('lastFiredAt devuelve null sin avisos y el más reciente después', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      expect(await dal.lastFiredAt(id, 'tvs', 'BYX:M1')).toBeNull()

      await dal.claimEvent(id, hit(), '2026-07-11T03:09:00.000Z')
      await dal.claimEvent(id, hit({ volTime: '2026-07-11T03:14:00' }), '2026-07-11T03:15:00.000Z')

      expect(await dal.lastFiredAt(id, 'tvs', 'BYX:M1')).toBe('2026-07-11T03:15:00.000Z')
      // Otro sujeto no contamina.
      expect(await dal.lastFiredAt(id, 'tvs', 'BYX:M9')).toBeNull()
    }
  })

  it('countEventsSince cuenta solo lo posterior al corte', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      await dal.claimEvent(id, hit({ volTime: 'v1' }), '2026-07-11T01:00:00.000Z')
      await dal.claimEvent(id, hit({ volTime: 'v2' }), '2026-07-11T05:00:00.000Z')

      expect(await dal.countEventsSince(id, '2026-07-11T00:00:00.000Z')).toBe(2)
      expect(await dal.countEventsSince(id, '2026-07-11T03:00:00.000Z')).toBe(1)
      expect(await dal.countEventsSince(id, '2026-07-11T06:00:00.000Z')).toBe(0)
    }
  })

  it('borrar la regla se lleva sus eventos (ON DELETE CASCADE)', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      await dal.claimEvent(id, hit(), '2026-07-11T03:09:00.000Z')
      await dal.deleteRule(DEVICE, id)

      expect(await dal.countEventsSince(id, '2026-01-01T00:00:00.000Z')).toBe(0)
    }
  })

  it('la marca de agua sobrevive a una reescritura', async () => {
    for (const dal of dals) {
      expect(await dal.getCursor('phenomena')).toBeNull()

      await dal.setCursor('phenomena', '2026-07-11T03:00:00', '2026-07-11T03:00:01.000Z')
      expect(await dal.getCursor('phenomena')).toBe('2026-07-11T03:00:00')

      await dal.setCursor('phenomena', '2026-07-11T03:05:00', '2026-07-11T03:05:01.000Z')
      expect(await dal.getCursor('phenomena')).toBe('2026-07-11T03:05:00')
    }
  })

  it('registra la entrega de un evento', async () => {
    for (const dal of dals) {
      const { id } = await dal.createRule(DEVICE, rule())
      const event = await dal.claimEvent(id, hit(), '2026-07-11T03:09:00.000Z')

      await expect(
        dal.recordDelivery(event!.id, DEVICE, { httpStatus: 201, error: null }),
      ).resolves.toBeUndefined()
    }
  })
})
