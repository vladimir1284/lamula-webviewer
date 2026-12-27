// Validaciones de regla: puras, sin servidor y sin `h3`. Las rutas traducen
// el resultado a un código HTTP; aquí se prueba la decisión, no el transporte.
import { describe, expect, it } from 'vitest'
import type { Radar } from '../../shared/contract'
import { isKnownSite, parseRuleId } from '../../server/utils/alert-rules'

const RADARS: Radar[] = [
  { site_id: 'BYX', icao: 'KBYX', lat: 24.6, lon: -81.7, height_m: 10, proj4: '+proj=aeqd', last_seen_at: '2026-07-11T03:08:18' },
]

describe('parseRuleId', () => {
  it('acepta un BIGSERIAL', () => {
    expect(parseRuleId('42')).toBe('42')
  })

  it.each([undefined, '', 'abc', '1; DROP TABLE', '-1', '1.5', '1'.repeat(20)])(
    'rechaza %p',
    (raw) => {
      expect(parseRuleId(raw as string | undefined)).toBeNull()
    },
  )
})

describe('isKnownSite', () => {
  it('un sitio conocido pasa', () => {
    expect(isKnownSite('BYX', RADARS)).toBe(true)
  })

  it('sin sitio pasa: una regla de punto puede no acotarse a un radar', () => {
    expect(isKnownSite(null, RADARS)).toBe(true)
    expect(isKnownSite(undefined, RADARS)).toBe(true)
  })

  it('un sitio inexistente no pasa', () => {
    // Guardarlo sería peor que rechazarlo: una regla que nunca dispara se
    // parece demasiado a una que funciona y no ha tenido ocasión.
    expect(isKnownSite('XXX', RADARS)).toBe(false)
  })

  it('distingue mayúsculas: los site_id del contrato van en mayúsculas', () => {
    expect(isKnownSite('byx', RADARS)).toBe(false)
  })
})
