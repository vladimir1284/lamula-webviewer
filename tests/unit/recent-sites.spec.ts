// Historial de radares (D62). La parte pura se prueba sola; la persistencia,
// contra el localStorage de happy-dom.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_RECENT_SITES,
  loadRecentSites,
  rememberSite,
  withRecent,
} from '~/composables/useRecentSites'

describe('withRecent (puro)', () => {
  it('el visitado va primero', () => {
    expect(withRecent(['AMX', 'BYX'], 'HDC')).toEqual(['HDC', 'AMX', 'BYX'])
  })

  it('volver a uno lo sube, no lo duplica', () => {
    expect(withRecent(['AMX', 'BYX', 'HDC'], 'HDC')).toEqual(['HDC', 'AMX', 'BYX'])
  })

  it('no crece más allá del tope', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F']
    expect(withRecent(many, 'G')).toHaveLength(MAX_RECENT_SITES)
    expect(withRecent(many, 'G')[0]).toBe('G')
  })
})

describe('loadRecentSites / rememberSite', () => {
  beforeEach(() => localStorage.clear())

  it('sin historial devuelve una lista vacía', () => {
    expect(loadRecentSites()).toEqual([])
  })

  it('recordar y releer da el mismo orden', () => {
    rememberSite('AMX')
    rememberSite('BYX')
    expect(loadRecentSites()).toEqual(['BYX', 'AMX'])
  })

  it('un valor corrupto se trata como «sin historial»', () => {
    localStorage.setItem('lamula:recent-sites', '{no json')
    expect(loadRecentSites()).toEqual([])
  })

  it('descarta entradas que no son cadenas', () => {
    localStorage.setItem('lamula:recent-sites', JSON.stringify(['AMX', 3, null, 'BYX']))
    expect(loadRecentSites()).toEqual(['AMX', 'BYX'])
  })
})
