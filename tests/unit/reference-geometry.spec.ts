import { describe, expect, it } from 'vitest'
import {
  effectiveGridStep,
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
  const lines = gridLines([-92.4, 27.9, -87.6, 32.1], 1)
  it('cubre el recuadro de borde a borde, en grados enteros', () => {
    expect(lines.filter(l => l.kind === 'lat').map(l => l.value)).toEqual([28, 29, 30, 31, 32])
    expect(lines.filter(l => l.kind === 'lon').map(l => l.value)).toEqual([-92, -91, -90, -89, -88])
    expect(lines[0]!.from).toEqual([-92.4, 28])
    expect(lines[0]!.to).toEqual([-87.6, 28])
    expect(lines.at(-1)!.from[1]).toBe(27.9)
    expect(lines.at(-1)!.to[1]).toBe(32.1)
  })
  it('paso 0.5 genera más líneas', () => {
    expect(gridLines([-92.4, 27.9, -87.6, 32.1], 0.5).length).toBeGreaterThan(lines.length)
  })
  it('al cruzar el antimeridiano la etiqueta da la longitud real', () => {
    expect(gridLines([178.5, 0.1, 182.5, 0.9], 1).map(l => l.label)).toEqual(['179°E', '180°W', '179°W', '178°W'])
  })
  it('recuadro vacío o paso inválido ⇒ sin líneas', () => {
    expect(gridLines([1, 1, 1, 1], 1)).toEqual([])
    expect(gridLines([0, 0, 5, 5], 0)).toEqual([])
  })
  it('el paso elegido se respeta de cerca y se engrosa de lejos', () => {
    expect(effectiveGridStep(1, 611)).toBe(1) // zoom 8
    expect(effectiveGridStep(0.5, 2446)).toBe(2) // zoom 6
    expect(effectiveGridStep(1, 78_271)).toBe(45) // zoom 1
    expect(effectiveGridStep(5, 611)).toBe(5)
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
  it('la retícula se marca más en fondo claro; en oscuro queda como los radiales', () => {
    const grid = { get: (k: string) => ({ refKind: 'grid' } as Record<string, unknown>)[k] }
    const light = referenceStyle(grid, LIGHT_OVERLAY_THEME).getStroke()!
    const dark = referenceStyle(grid, DARK_OVERLAY_THEME).getStroke()!
    expect(light.getColor()).toBe(LIGHT_OVERLAY_THEME.refGrid)
    expect(light.getWidth()).toBeGreaterThan(dark.getWidth()!)
    expect(dark.getColor()).toBe(DARK_OVERLAY_THEME.refLineMuted)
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
