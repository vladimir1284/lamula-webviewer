import { describe, expect, it } from 'vitest'
import { serializeSubscription, urlBase64ToUint8Array } from '~/utils/push/key'

describe('urlBase64ToUint8Array', () => {
  it('decodifica base64url sin relleno', () => {
    // 'Hola' → base64 'SG9sYQ==' → base64url sin relleno 'SG9sYQ'
    expect([...urlBase64ToUint8Array('SG9sYQ')]).toEqual([72, 111, 108, 97])
  })

  it('traduce los dos caracteres propios de base64url', () => {
    // 0xFB 0xFF 0xBF → base64 '+/+/' → base64url '-_-_'
    expect([...urlBase64ToUint8Array('-_-_')]).toEqual([251, 255, 191])
  })

  it('produce los 65 bytes de una clave VAPID P-256 sin comprimir', () => {
    // Una clave real mide 65 bytes (0x04 + X + Y); 87 caracteres base64url.
    const key = 'B' + 'A'.repeat(86)
    expect(urlBase64ToUint8Array(key)).toHaveLength(65)
  })
})

describe('serializeSubscription', () => {
  const fake = (json: unknown) => ({ toJSON: () => json }) as unknown as PushSubscription

  it('normaliza una suscripción completa', () => {
    const out = serializeSubscription(fake({
      endpoint: 'https://push.example/abc',
      expirationTime: null,
      keys: { p256dh: 'pub', auth: 'secret' },
    }))
    expect(out).toEqual({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'pub', auth: 'secret' },
    })
  })

  it('devuelve null si falta cualquier pieza', () => {
    expect(serializeSubscription(fake({ endpoint: 'https://push.example/abc' }))).toBeNull()
    expect(serializeSubscription(fake({ keys: { p256dh: 'pub', auth: 'secret' } }))).toBeNull()
    expect(serializeSubscription(fake({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'pub' },
    }))).toBeNull()
  })
})
