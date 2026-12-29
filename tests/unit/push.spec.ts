import { describe, expect, it } from 'vitest'
import { zAlertRuleInput } from '#shared/contract'
import { AlertsMemoryDal } from '~/server/dal/alerts-memory'
import type { PushTransport } from '~/server/utils/push'
import { PUSH_TTL_S, hashEndpoint, pushTopic, resolveVapid, sendPushTo } from '~/server/utils/push'

const VAPID = { subject: 'mailto:a@b.c', publicKey: 'pub', privateKey: 'priv' }
const PAYLOAD = { title: 'TVS', body: 'Mesociclón a 12 km', url: '/BYX/N0B/20260711T030818' }

async function seeded() {
  const dal = new AlertsMemoryDal()
  await dal.upsertDevice('hash1', {
    endpoint: 'https://push.example/abc',
    keys: { p256dh: 'pub', auth: 'secret' },
    platform: 'web',
    locale: 'es',
  })
  return dal
}

/** Transporte falso que registra las llamadas y responde lo que se le diga. */
function transportThat(outcome: { statusCode: number } | Error) {
  const calls: Parameters<PushTransport>[] = []
  const transport: PushTransport = async (...args) => {
    calls.push(args)
    if (outcome instanceof Error) throw outcome
    return outcome
  }
  return { transport, calls }
}

describe('resolveVapid', () => {
  it('devuelve null sin par completo de claves — nunca un valor por defecto', () => {
    expect(resolveVapid({})).toBeNull()
    expect(resolveVapid({ vapidPublicKey: 'pub' })).toBeNull()
    expect(resolveVapid({ vapidPrivateKey: 'priv' })).toBeNull()
    expect(resolveVapid({ vapidPublicKey: '  ', vapidPrivateKey: 'priv' })).toBeNull()
  })

  it('con el par completo resuelve y pone un subject por defecto', () => {
    expect(resolveVapid({ vapidPublicKey: 'pub', vapidPrivateKey: 'priv' })).toEqual({
      subject: 'mailto:soporte@ladetec.com',
      publicKey: 'pub',
      privateKey: 'priv',
    })
  })

  it('respeta el subject configurado', () => {
    expect(resolveVapid({
      vapidPublicKey: 'pub',
      vapidPrivateKey: 'priv',
      vapidSubject: 'https://webviewer.ladetec.com',
    })!.subject).toBe('https://webviewer.ladetec.com')
  })
})

describe('hashEndpoint', () => {
  it('es estable y distingue endpoints', () => {
    expect(hashEndpoint('https://push.example/abc')).toBe(hashEndpoint('https://push.example/abc'))
    expect(hashEndpoint('https://push.example/abc'))
      .not.toBe(hashEndpoint('https://push.example/xyz'))
    expect(hashEndpoint('x')).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('sendPushTo', () => {
  it('entrega, sella last_ok_at y manda las opciones del contrato', async () => {
    const dal = await seeded()
    const { transport, calls } = transportThat({ statusCode: 201 })

    const res = await sendPushTo(dal, (await dal.getDevice('hash1'))!, PAYLOAD, VAPID, transport)

    expect(res).toEqual({ ok: true, statusCode: 201 })
    expect(dal.lastOkAt('hash1')).not.toBeNull()
    expect(calls[0]![0]).toEqual({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'pub', auth: 'secret' },
    })
    expect(calls[0]![1]).toBe(JSON.stringify(PAYLOAD))
    expect(calls[0]![2]).toMatchObject({
      vapidDetails: VAPID,
      TTL: PUSH_TTL_S,
      urgency: 'high',
    })
  })

  it('manda `topic` solo si el payload trae tag', async () => {
    const dal = await seeded()
    const device = (await dal.getDevice('hash1'))!

    const sinTag = transportThat({ statusCode: 201 })
    await sendPushTo(dal, device, PAYLOAD, VAPID, sinTag.transport)
    expect(sinTag.calls[0]![2]).not.toHaveProperty('topic')

    const conTag = transportThat({ statusCode: 201 })
    await sendPushTo(dal, device, { ...PAYLOAD, tag: 'cell_dbz:HGX:123' }, VAPID, conTag.transport)
    expect(conTag.calls[0]![2].topic).toHaveLength(32)
  })

  it.each([410, 404])('un %i caduca el dispositivo pero conserva sus reglas', async (code) => {
    const dal = await seeded()
    await dal.createRule('hash1', zAlertRuleInput.parse({ name: 'Casa', scope: 'site', siteId: 'BYX' }))
    const { transport } = transportThat(Object.assign(new Error('Gone'), { statusCode: code }))

    const res = await sendPushTo(dal, (await dal.getDevice('hash1'))!, PAYLOAD, VAPID, transport)

    expect(res).toMatchObject({ ok: false, gone: true, statusCode: code })
    expect(await dal.getDevice('hash1')).toBeNull()
    expect(await dal.listRulesByDevice('hash1')).toHaveLength(1)
  })

  it('un fallo recuperable conserva el dispositivo y cuenta el fallo', async () => {
    const dal = await seeded()
    const { transport } = transportThat(Object.assign(new Error('boom'), { statusCode: 500 }))

    const res = await sendPushTo(dal, (await dal.getDevice('hash1'))!, PAYLOAD, VAPID, transport)

    expect(res).toMatchObject({ ok: false, gone: false, statusCode: 500, error: 'boom' })
    expect(await dal.getDevice('hash1')).not.toBeNull()
    expect(dal.failCount('hash1')).toBe(1)
  })

  it('un error sin statusCode (red caída) no se trata como suscripción muerta', async () => {
    const dal = await seeded()
    const { transport } = transportThat(new Error('ECONNREFUSED'))

    const res = await sendPushTo(dal, (await dal.getDevice('hash1'))!, PAYLOAD, VAPID, transport)

    expect(res).toMatchObject({ ok: false, gone: false, statusCode: null })
    expect(await dal.getDevice('hash1')).not.toBeNull()
  })
})

/**
 * El validador de `topic` lo aplica `web-push` DENTRO de `sendNotification`, y
 * en esta suite el transporte está mockeado: un test con mock no puede cazar un
 * topic ilegal. Por eso se importa el validador REAL de la librería, aunque sea
 * por ruta profunda — si web-push mueve ese fichero, este test rompe, que es
 * preferible a la falsa seguridad que tenía antes (el caso de prueba era
 * `'x'.repeat(40)`, legal en base64url, y pasaba con un `topic` roto en
 * producción: `cell_dbz:HGX:123` tumbaba todos los envíos del evaluador).
 */
describe('pushTopic', () => {
  it('siempre produce un topic que `web-push` acepta', async () => {
    // @ts-expect-error — los tipos de `web-push` solo declaran la superficie
    // pública, y este helper es interno. Importarlo igual es deliberado: es el
    // único validador que dice la verdad sobre lo que la librería acepta.
    const { validate } = (await import('web-push/src/urlsafe-base64-helper.js')) as {
      validate: (s: string) => boolean
    }

    for (const tag of [
      'cell_dbz:HGX:123',
      'meso:BYX:7',
      'tvs:AMX:cell/42',
      'lightning:HDC:2026-12-23T09:30:00Z',
      'radar_down:LCH',
      '',
    ]) {
      const topic = pushTopic(tag)
      expect(topic.length, tag).toBeLessThanOrEqual(32)
      expect(validate(topic), tag).toBe(true)
    }
  })

  it('es estable: el mismo sujeto coalesce, uno distinto no', () => {
    expect(pushTopic('cell_dbz:HGX:123')).toBe(pushTopic('cell_dbz:HGX:123'))
    expect(pushTopic('cell_dbz:HGX:123')).not.toBe(pushTopic('cell_dbz:HGX:124'))
    // Recortar caracteres ilegales en vez de hashear colisionaría acá.
    expect(pushTopic('a:b')).not.toBe(pushTopic('ab'))
  })
})
