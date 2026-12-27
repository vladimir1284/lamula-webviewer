// Distancia, rumbo y radar más cercano (D62). Puro: sin red, sin Vue.
import { describe, expect, it } from 'vitest'
import {
  bearingDeg,
  clientLatLon,
  compassPoint,
  haversineM,
  nearest,
} from '#shared/geo/nearest'
import { radars } from '../helpers/derive'

describe('haversineM', () => {
  it('un punto consigo mismo da cero', () => {
    expect(haversineM({ lat: 25, lon: -80 }, { lat: 25, lon: -80 })).toBe(0)
  })

  it('un grado de latitud son ~111 km en cualquier meridiano', () => {
    const d = haversineM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })
    expect(d).toBeGreaterThan(111_000)
    expect(d).toBeLessThan(111_400)
  })

  it('un grado de longitud encoge con la latitud', () => {
    const ecuador = haversineM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })
    const norte = haversineM({ lat: 60, lon: 0 }, { lat: 60, lon: 1 })
    // cos(60°) = 0,5
    expect(norte / ecuador).toBeCloseTo(0.5, 2)
  })

  it('es simétrica', () => {
    const a = { lat: 25.61, lon: -80.41 }
    const b = { lat: 24.6, lon: -81.7 }
    expect(haversineM(a, b)).toBeCloseTo(haversineM(b, a), 6)
  })
})

describe('bearingDeg / compassPoint', () => {
  const origin = { lat: 25, lon: -80 }

  it('los cuatro rumbos principales', () => {
    expect(compassPoint(bearingDeg(origin, { lat: 26, lon: -80 }))).toBe('n')
    expect(compassPoint(bearingDeg(origin, { lat: 24, lon: -80 }))).toBe('s')
    expect(compassPoint(bearingDeg(origin, { lat: 25, lon: -79 }))).toBe('e')
    expect(compassPoint(bearingDeg(origin, { lat: 25, lon: -81 }))).toBe('w')
  })

  it('un punto al noreste se nombra noreste', () => {
    expect(compassPoint(bearingDeg(origin, { lat: 25.5, lon: -79.5 }))).toBe('ne')
  })

  it('el rumbo siempre cae en [0, 360)', () => {
    for (const to of [{ lat: 80, lon: 179 }, { lat: -80, lon: -179 }, { lat: 0, lon: 0 }]) {
      const b = bearingDeg(origin, to)
      expect(b).toBeGreaterThanOrEqual(0)
      expect(b).toBeLessThan(360)
    }
  })

  it('compassPoint tolera grados fuera de rango', () => {
    expect(compassPoint(360)).toBe('n')
    expect(compassPoint(-90)).toBe('w')
    expect(compassPoint(450)).toBe('e')
  })
})

describe('nearest', () => {
  it('una lista vacía no tiene elemento más cercano', () => {
    expect(nearest({ lat: 25, lon: -80 }, [])).toBeNull()
  })

  it('elige el radar más cercano del catálogo grabado', () => {
    // Un punto pegado a cada radar debe devolver ese radar: no hace falta
    // conocer el catálogo de memoria para que el test sea real.
    for (const r of radars) {
      expect(nearest({ lat: r.lat + 0.01, lon: r.lon + 0.01 }, radars)?.site_id).toBe(r.site_id)
    }
  })

  it('con empate gana el primero de la lista', () => {
    const a = { site_id: 'A', lat: 0, lon: -1 }
    const b = { site_id: 'B', lat: 0, lon: 1 }
    expect(nearest({ lat: 0, lon: 0 }, [a, b])?.site_id).toBe('A')
    expect(nearest({ lat: 0, lon: 0 }, [b, a])?.site_id).toBe('B')
  })
})

describe('clientLatLon', () => {
  it('lee las cabeceras de Cloudflare', () => {
    expect(clientLatLon({ 'cf-iplatitude': '25.61', 'cf-iplongitude': '-80.41' }))
      .toEqual({ lat: 25.61, lon: -80.41 })
  })

  it('sin cabeceras no inventa una posición', () => {
    // Es el camino NORMAL mientras la Managed Transform no esté activada.
    expect(clientLatLon({})).toBeNull()
    expect(clientLatLon({ 'cf-iplatitude': '25.61' })).toBeNull()
  })

  it('descarta basura y valores fuera de rango', () => {
    expect(clientLatLon({ 'cf-iplatitude': 'x', 'cf-iplongitude': '-80' })).toBeNull()
    expect(clientLatLon({ 'cf-iplatitude': '91', 'cf-iplongitude': '0' })).toBeNull()
    expect(clientLatLon({ 'cf-iplatitude': '0', 'cf-iplongitude': '181' })).toBeNull()
  })

  it('(0, 0) se trata como «no se sabe»', () => {
    expect(clientLatLon({ 'cf-iplatitude': '0', 'cf-iplongitude': '0' })).toBeNull()
  })
})
