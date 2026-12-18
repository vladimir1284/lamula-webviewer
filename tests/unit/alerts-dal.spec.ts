import { beforeEach, describe, expect, it } from 'vitest'
import type { PushSubscriptionInput } from '#shared/contract'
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
