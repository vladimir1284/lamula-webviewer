// Capas vectoriales de referencia (#21): anillos, radiales y retícula.
// Una VectorLayer por tipo, con zIndex 16 (sobre raster 5/máscara 10/viento
// 15, bajo labels 18 y fenómenos 20). Estilos por tema (#20); geodésicos:
// los anillos con `circular()` sobre la esfera, igual que la cobertura.
import type { Geometry } from 'ol/geom'
import Feature from 'ol/Feature'
import { LineString, Point } from 'ol/geom'
import { circular } from 'ol/geom/Polygon'
import { fromLonLat, transformExtent } from 'ol/proj'
import { offset } from 'ol/sphere'
import Fill from 'ol/style/Fill'
import Stroke from 'ol/style/Stroke'
import Style from 'ol/style/Style'
import Text from 'ol/style/Text'
import VectorLayer from 'ol/layer/Vector'
import type VectorSource from 'ol/source/Vector'
import type { OverlayTheme } from '#shared/overlay-theme'
import { DARK_OVERLAY_THEME } from '#shared/overlay-theme'
import type { GeoExtent, RangeUnits } from './reference-geometry'
import { effectiveGridStep, gridLines, radialSpecs, ringSpecs } from './reference-geometry'

export const REFERENCE_Z_INDEX = 16
const RING_POINTS = 128

export type ReferenceKind = 'ring' | 'radial' | 'grid'
const KIND_PROP = 'refKind'
const LABEL_PROP = 'refLabel'

type LabelAlign = 'left' | 'center' | 'right'

function labelFeature(
  coord: number[],
  label: string,
  kind: ReferenceKind,
  offsetY: number,
  offsetX = 0,
  align: LabelAlign = 'center',
): Feature {
  const f = new Feature(new Point(coord))
  f.set(KIND_PROP, kind)
  f.set('isLabel', true)
  f.set(LABEL_PROP, label)
  f.set('offsetY', offsetY)
  f.set('offsetX', offsetX)
  f.set('align', align)
  return f
}

function lineFeature(geometry: Geometry, kind: ReferenceKind): Feature {
  const f = new Feature(geometry)
  f.set(KIND_PROP, kind)
  return f
}

/** Anillos con etiqueta en su extremo norte. */
export function buildRingFeatures(
  lon: number,
  lat: number,
  maxRangeM: number,
  step: number,
  units: RangeUnits,
): Feature[] {
  const out: Feature[] = []
  for (const ring of ringSpecs(maxRangeM, step, units)) {
    const circle = circular([lon, lat], ring.radiusM, RING_POINTS)
    circle.transform('EPSG:4326', 'EPSG:3857')
    out.push(lineFeature(new LineString(circle.getCoordinates()[0]!), 'ring'))
    const north = fromLonLat(offset([lon, lat], ring.radiusM, 0))
    out.push(labelFeature(north, ring.label, 'ring', -6))
  }
  return out
}

/** Radiales del sitio al alcance máximo, con el azimut en la punta. */
export function buildRadialFeatures(lon: number, lat: number, maxRangeM: number, step: number): Feature[] {
  const out: Feature[] = []
  const center = fromLonLat([lon, lat])
  for (const r of radialSpecs(step)) {
    const tip = fromLonLat(offset([lon, lat], maxRangeM, (r.azimuthDeg * Math.PI) / 180))
    out.push(lineFeature(new LineString([center, tip]), 'radial'))
    out.push(labelFeature(tip, r.label, 'radial', -8))
  }
  return out
}

/**
 * Retícula lat/lon sobre toda la vista (`extent3857`), rotulada en los cuatro
 * bordes: los paneles flotantes tapan tramos de cada uno, y con una sola
 * etiqueta por línea muchas quedarían debajo.
 */
export function buildGridFeatures(extent3857: number[], resolution: number, step: number): Feature[] {
  const out: Feature[] = []
  const extent = transformExtent(extent3857, 'EPSG:3857', 'EPSG:4326') as GeoExtent
  for (const g of gridLines(extent, effectiveGridStep(step, resolution))) {
    const a = fromLonLat(g.from)
    const b = fromLonLat(g.to)
    out.push(lineFeature(new LineString([a, b]), 'grid'))
    if (g.kind === 'lat') {
      out.push(labelFeature(a, g.label, 'grid', -7, 4, 'left'))
      out.push(labelFeature(b, g.label, 'grid', -7, -4, 'right'))
    }
    else {
      out.push(labelFeature(a, g.label, 'grid', -8, 4, 'left'))
      out.push(labelFeature(b, g.label, 'grid', 9, 4, 'left'))
    }
  }
  return out
}

const cache = new Map<string, Style>()

/** estilo por feature según el tema; cacheado por tono + tipo */
export function referenceStyle(
  feature: { get(key: string): unknown },
  theme: OverlayTheme = DARK_OVERLAY_THEME,
): Style {
  const kind = feature.get(KIND_PROP) as ReferenceKind
  const isLabel = feature.get('isLabel') === true
  if (!isLabel) {
    const key = `${theme.tone}|${kind}|line`
    let s = cache.get(key)
    if (!s) {
      s = new Style({
        stroke: new Stroke({
          color: kind === 'ring' ? theme.refLine : kind === 'grid' ? theme.refGrid : theme.refLineMuted,
          width: kind === 'ring' ? 1.25 : kind === 'grid' ? theme.refGridWidth : 1,
          // radiales discontinuos y más tenues que los anillos
          lineDash: kind === 'radial' ? [6, 6] : kind === 'grid' ? [2, 6] : undefined,
        }),
      })
      cache.set(key, s)
    }
    return s
  }
  const label = String(feature.get(LABEL_PROP))
  const offsetY = Number(feature.get('offsetY'))
  const offsetX = Number(feature.get('offsetX'))
  const textAlign = feature.get('align') as LabelAlign
  const key = `${theme.tone}|${kind}|${label}|${offsetX}|${offsetY}|${textAlign}`
  let s = cache.get(key)
  if (!s) {
    s = new Style({
      text: new Text({
        text: label,
        font: '11px ui-monospace, monospace',
        fill: new Fill({ color: theme.refLabel }),
        stroke: new Stroke({ color: theme.refLabelHalo, width: 3 }),
        offsetX,
        offsetY,
        textAlign,
        overflow: false,
      }),
    })
    cache.set(key, s)
  }
  return s
}

export function createReferenceLayer(
  source: VectorSource,
  getTheme: () => OverlayTheme,
  visible: boolean,
  /** redibujar durante el gesto: la retícula sigue a la vista, no al sitio */
  followView = false,
): VectorLayer<VectorSource> {
  return new VectorLayer({
    source,
    zIndex: REFERENCE_Z_INDEX,
    visible,
    declutter: false,
    updateWhileInteracting: followView,
    updateWhileAnimating: followView,
    style: f => referenceStyle(f, getTheme()),
  })
}
