import { describe, expect, it } from 'vitest'
import { BASE_MAP_IDS, baseMapTone, effectiveMapTone } from '../../shared/basemaps'
import { DARK_OVERLAY_THEME, LIGHT_OVERLAY_THEME, overlayTheme } from '../../shared/overlay-theme'
import { overlayStyle } from '../../utils/map/phenomena-layer'
import { annotationStyle, ANNOTATION_PROP } from '../../utils/map/annotation-layer'
import { coverageCenterStyle } from '../../utils/map/coverage-rings-layer'
import { Feature } from 'ol'
import { Point } from 'ol/geom'

describe('tono del mapa base (#20)', () => {
  it('cada mapa del catálogo y off tienen tono', () => {
    for (const id of [...BASE_MAP_IDS, 'off' as const]) expect(['dark', 'light']).toContain(baseMapTone(id))
  })
  it('off y carto-dark son oscuros; osm/voyager/positron claros', () => {
    expect(baseMapTone('off')).toBe('dark')
    expect(baseMapTone('carto-dark')).toBe('dark')
    expect(baseMapTone('osm')).toBe('light')
    expect(baseMapTone('carto-voyager')).toBe('light')
    expect(baseMapTone('carto-positron')).toBe('light')
  })
  it('el satélite fuerza fondo oscuro sea cual sea el mapa base', () => {
    expect(effectiveMapTone('osm', true)).toBe('dark')
    expect(effectiveMapTone('carto-positron', true)).toBe('dark')
    expect(effectiveMapTone('osm', false)).toBe('light')
    expect(effectiveMapTone('off', false)).toBe('dark')
  })
  it('overlayTheme mapea tono a variante', () => {
    expect(overlayTheme('dark')).toBe(DARK_OVERLAY_THEME)
    expect(overlayTheme('light')).toBe(LIGHT_OVERLAY_THEME)
  })
})

describe('los estilos siguen el tema', () => {
  const past = { get: (k: string) => ({ f4: 'past' } as Record<string, unknown>)[k] }
  it('trayectoria: dos temas ⇒ dos estilos distintos (la caché no los mezcla)', () => {
    const d = overlayStyle(past, DARK_OVERLAY_THEME)
    const l = overlayStyle(past, LIGHT_OVERLAY_THEME)
    expect(d).not.toBe(l)
    expect(overlayStyle(past, LIGHT_OVERLAY_THEME)).toBe(l)
  })
  it('los colores semánticos del meso no cambian con el tema', () => {
    const f = { get: (k: string) => ({ f4: 'meso', severe: true } as Record<string, unknown>)[k] }
    const color = (s: unknown) => (s as import('ol/style/Style').default).getStroke()!.getColor()
    expect(color(overlayStyle(f, DARK_OVERLAY_THEME))).toBe(color(overlayStyle(f, LIGHT_OVERLAY_THEME)))
  })
  it('anotación: halo cambia, el color elegido por el usuario no', () => {
    const f = { get: (k: string) => (k === ANNOTATION_PROP ? { id: 'x', kind: 'arrow', color: '#ff0000', coords: [[0, 0], [1, 1]] } : undefined) }
    const [haloD, inkD] = annotationStyle(f, DARK_OVERLAY_THEME)
    const [haloL, inkL] = annotationStyle(f, LIGHT_OVERLAY_THEME)
    expect(haloD!.getStroke()!.getColor()).toBe(DARK_OVERLAY_THEME.annotationHalo)
    expect(haloL!.getStroke()!.getColor()).toBe(LIGHT_OVERLAY_THEME.annotationHalo)
    expect(inkD!.getStroke()!.getColor()).toBe('#ff0000')
    expect(inkL!.getStroke()!.getColor()).toBe('#ff0000')
  })
  it('cobertura: marcador y etiqueta toman el tema', () => {
    const feat = new Feature(new Point([0, 0]))
    feat.set('coverageSite', 'AMX')
    feat.set('contributing', true)
    const s = coverageCenterStyle(feat, LIGHT_OVERLAY_THEME)
    expect(s.getText()!.getFill()!.getColor()).toBe(LIGHT_OVERLAY_THEME.coverageLabel)
  })
})

describe('halo del icono de celda (#20)', () => {
  it('fondo oscuro lleva halo claro; fondo claro no', () => {
    expect(DARK_OVERLAY_THEME.cellHalo).not.toBe('')
    expect(LIGHT_OVERLAY_THEME.cellHalo).toBe('')
  })
})
