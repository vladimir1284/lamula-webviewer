import { describe, expect, it } from 'vitest'
import type { Radar } from '../../shared/contract'
import { searchRadars } from '../../utils/radar-search'

const radar = (site_id: string, icao: string | null = null) => ({ site_id, icao }) as Radar
const RADARS = ['AMX', 'BYX', 'HDC', 'JUA', 'TBW', 'KEY', 'MAX'].map(s => radar(s))
const ids = (q: string, list = RADARS) => searchRadars(list, q).map(r => r.site_id)

describe('searchRadars', () => {
  it('sin texto devuelve el catálogo tal cual', () => {
    expect(ids('')).toEqual(RADARS.map(r => r.site_id))
    expect(ids('  ')).toHaveLength(RADARS.length)
  })
  it('acepta la K delante aunque el catálogo no traiga icao', () => {
    for (const q of ['KAMX', 'kamx', 'k-amx', ' K AMX ']) expect(ids(q)).toEqual(['AMX'])
  })
  it('escribir KAMX letra a letra nunca pierde a AMX', () => {
    for (const q of ['K', 'KA', 'KAM', 'KAMX']) expect(ids(q)).toContain('AMX')
  })
  it('un código que empieza por K va primero', () => {
    expect(ids('K')[0]).toBe('KEY')
    expect(ids('KEY')[0]).toBe('KEY')
  })
  it('T y P solo con el indicativo completo', () => {
    expect(ids('TJUA')).toEqual(['JUA'])
    expect(ids('TB')).toEqual(['TBW'])
  })
  it('el principio del código va antes que el medio', () => {
    expect(ids('A')).toEqual(['AMX', 'JUA', 'MAX'])
  })
  it('usa icao cuando existe', () => {
    expect(ids('PHKI', [radar('HKI', 'PHKI'), ...RADARS])).toEqual(['HKI'])
  })
  it('sin coincidencias, vacío', () => {
    expect(ids('ZZZ')).toEqual([])
  })
})
