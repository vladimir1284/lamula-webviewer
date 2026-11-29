import { describe, expect, it } from 'vitest'
import {
  formatLat,
  formatLon,
  gridLines,
  M_PER_NM,
  radialSpecs,
  ringSpecs,
} from '../../utils/map/reference-geometry'
import { normalizeSpacing } from '../../composables/useReferenceSpacing'
import { buildRingFeatures, referenceStyle } from '../../utils/map/reference-layer'
import { DARK_OVERLAY_THEME, LIGHT_OVERLAY_THEME } from '../../shared/overlay-theme'

describe('ringSpecs', () => {
  it('9 anillos de 50 km hasta 460 km', () => {
    const r = ringSpecs(460_000, 50, 'si')
    expect(r).toHaveLength(9)
    expect(r[0]).toEqual({ radiusM: 50_000, label: '50 km' })
    expect(r.at(-1)!.label).toBe('450 km')
  })
  it('incluye el anillo que coincide con el alcance', () => {
    expect(ringSpecs(100_000, 50, 'si')).toHaveLength(2)
  })
  it('imperial: nm, radio en metros náuticos', () => {
    const r = ringSpecs(230 * M_PER_NM, 50, 'imperial')
    expect(r).toHaveLength(4)
    expect(r[1]).toEqual({ radiusM: 100 * M_PER_NM, label: '100 nm' })
  })
  it('entradas inválidas ⇒ vacío', () => {
    expect(ringSpecs(0, 50, 'si')).toEqual([])
    expect(ringSpecs(100_000, 0, 'si')).toEqual([])
  })
})

describe('radialSpecs', () => {
  it('cada 30° ⇒ 12 radiales 0…330', () => {
    const r = radialSpecs(30)
    expect(r).toHaveLength(12)
    expect(r[0]!.label).toBe('0°')
    expect(r.at(-1)!.label).toBe('330°')
  })
  it('cada 45° ⇒ 8; cada 90° ⇒ 4', () => {
    expect(radialSpecs(45)).toHaveLength(8)
    expect(radialSpecs(90)).toHaveLength(4)
  })
  it('paso inválido ⇒ vacío', () => {
    expect(radialSpecs(0)).toEqual([])
    expect(radialSpecs(400)).toEqual([])
  })
})

describe('gridLines', () => {
  const lines = gridLines(30, -90, 230_000, 1)
  it('paralelos y meridianos enteros dentro del recuadro', () => {
    const lat = lines.filter(l => l.kind === 'lat').map(l => l.value)
    const lon = lines.filter(l => l.kind === 'lon').map(l => l.value)
    expect(lat).toEqual([28, 29, 30, 31, 32])
    expect(lon[0]).toBeLessThan(-90)
    expect(lon.at(-1)).toBeGreaterThan(-90)
    expect(lon.every(v => Number.isInteger(v))).toBe(true)
  })
  it('paso 0.5 genera más líneas', () => {
    expect(gridLines(30, -90, 230_000, 0.5).length).toBeGreaterThan(lines.length)
  })
  it('etiquetas con hemisferio', () => {
    expect(formatLat(25)).toBe('25°N')
    expect(formatLat(-3.5)).toBe('3.5°S')
    expect(formatLon(-90)).toBe('90°W')
    expect(formatLon(0)).toBe('0°')
  })
})

describe('capa de referencia', () => {
  it('un anillo y su etiqueta por radio', () => {
    expect(buildRingFeatures(-90, 30, 100_000, 50, 'si')).toHaveLength(4)
  })
  it('estilo por tema: dos temas ⇒ estilos distintos', () => {
    const f = { get: (k: string) => ({ refKind: 'ring' } as Record<string, unknown>)[k] }
    expect(referenceStyle(f, DARK_OVERLAY_THEME)).not.toBe(referenceStyle(f, LIGHT_OVERLAY_THEME))
  })
  it('radiales más tenues y discontinuos que anillos', () => {
    const mk = (k: string) => ({ get: (key: string) => ({ refKind: k } as Record<string, unknown>)[key] })
    const ring = referenceStyle(mk('ring'), DARK_OVERLAY_THEME).getStroke()!
    const radial = referenceStyle(mk('radial'), DARK_OVERLAY_THEME).getStroke()!
    expect(ring.getLineDash()).toBeNull()
    expect(radial.getLineDash()).not.toBeNull()
    expect(radial.getColor()).toBe(DARK_OVERLAY_THEME.refLineMuted)
  })
})

describe('normalizeSpacing', () => {
  it('valores fuera del catálogo vuelven al default', () => {
    expect(normalizeSpacing({ ringStep: 7, radialStep: 'x', gridStep: 99 })).toEqual({ ringStep: 50, radialStep: 30, gridStep: 1 })
  })
  it('valores válidos se conservan', () => {
    expect(normalizeSpacing({ ringStep: 100, radialStep: 45, gridStep: 0.5 })).toEqual({ ringStep: 100, radialStep: 45, gridStep: 0.5 })
  })
  it('basura ⇒ defaults', () => {
    expect(normalizeSpacing(null)).toEqual({ ringStep: 50, radialStep: 30, gridStep: 1 })
  })
})

describe('capas Natural Earth (#22)', () => {
  it('estilos por tipo y por tema', async () => {
    const { geoStyle } = await import('../../utils/map/geo-layer')
    expect(geoStyle('coast', DARK_OVERLAY_THEME)).not.toBe(geoStyle('coast', LIGHT_OVERLAY_THEME))
    expect(geoStyle('borders').getStroke()!.getLineDash()).not.toBeNull()
    expect(geoStyle('rivers').getStroke()!.getColor()).toBe(DARK_OVERLAY_THEME.refLineMuted)
  })
  it('atribución solo cuando hay capa Natural Earth', async () => {
    const { attributionsFor } = await import('../../shared/attributions')
    expect(attributionsFor('osm', false)).not.toContain('Natural Earth')
    expect(attributionsFor('osm', false, true)).toContain('Natural Earth')
  })
})
