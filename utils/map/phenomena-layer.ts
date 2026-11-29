// Features + estilos de la capa vectorial de fenómenos (F4).
//
// Posición de celda/meso: columnas lat/lon de la fila (EPSG:4326 → mapa).
// Tracks past/forecast: [x_km, y_km] AEQD radar-céntricos → metros
// (utils/overlay/tracks.ts) → transform desde la proyección registrada del
// radar (`AEQD:{site}` — registerRadarProjection). Convención de dibujo
// SCIT: pasado punteado con puntos por vértice, pronóstico continuo con
// cruces. Estilos CACHEADOS por clave — con 100+ celdas por volumen, un
// `new Style` por feature y por frame tira el frame budget.
import type { Phenomenon } from '#shared/contract'
import { mesoAttrs, stormCellAttrs } from '#shared/contract'
import Feature from 'ol/Feature'
import { LineString, MultiPoint, Point } from 'ol/geom'
import { circular } from 'ol/geom/Polygon'
import type { OverlayTheme } from '#shared/overlay-theme'
import { DARK_OVERLAY_THEME } from '#shared/overlay-theme'
import { fromLonLat, transform } from 'ol/proj'
import CircleStyle from 'ol/style/Circle'
import Fill from 'ol/style/Fill'
import Icon from 'ol/style/Icon'
import RegularShape from 'ol/style/RegularShape'
import Stroke from 'ol/style/Stroke'
import Style from 'ol/style/Style'
import Text from 'ol/style/Text'
import { trackChain } from '../overlay/tracks'

/** discriminador de estilo/hit-testing, en la prop 'f4' de cada feature */
export type OverlayFeatureKind =
  | 'cell'
  | 'past'
  | 'pastDot'
  | 'forecast'
  | 'forecastDot'
  | 'meso'
  | 'tvs'

const MESO_COLOR = '#f59e0b' // amber-500
const SEVERE_COLOR = '#ef4444' // red-500
/** mesociclón con strength_rank ≥ 5: convención NWS de "fuerte" */
const MESO_SEVERE_RANK = 5

// Combo marca+halo compartido con las etiquetas de TimelineStrip.vue
// (TICK_NAVY) — si uno cambia, el otro debe cambiar a mano.
const TRACK_NAVY = '#0C447C'

/** rango dBZ estándar NWS → radio del marker de celda, en px, clamp fuera de rango */
const DBZ_MIN = 5
const DBZ_MAX = 75
const RADIUS_MIN = 5
const RADIUS_MAX = 14
const RADIUS_FALLBACK = 7 // sin dbz_max: tamaño previo por defecto

/** compartida con utils/map/mosaic-cells-layer.ts (P5): misma curva, no duplicar la calibración */
export function dbzToRadius(dbzMax: number | null | undefined): number {
  if (dbzMax === null || dbzMax === undefined || Number.isNaN(dbzMax)) return RADIUS_FALLBACK
  const clamped = Math.min(DBZ_MAX, Math.max(DBZ_MIN, dbzMax))
  const t = (clamped - DBZ_MIN) / (DBZ_MAX - DBZ_MIN)
  return RADIUS_MIN + t * (RADIUS_MAX - RADIUS_MIN)
}

/** trayectorias pasado/futuro: visibles solo si el caller las habilita (default oculto) */
export interface TrackVisibility {
  pastVisible: (cellId: string | null) => boolean
  futureVisible: (cellId: string | null) => boolean
}

/**
 * Features de un volumen de fenómenos, ya filtrado por capas activas.
 * `projCode` es la AEQD registrada del radar (para los tracks).
 */
export function buildPhenomenaFeatures(
  phenomena: Phenomenon[],
  selectedCell: string | null,
  projCode: string,
  trackVis: TrackVisibility,
): Feature[] {
  const features: Feature[] = []

  for (const row of phenomena) {
    if (row.kind === 'storm_cell') {
      const attrs = stormCellAttrs(row.attrs)
      const pos = fromLonLat([row.lon, row.lat])
      const selected = row.cell_id !== null && row.cell_id === selectedCell

      const marker = new Feature(new Point(pos))
      marker.setProperties({
        f4: 'cell' satisfies OverlayFeatureKind,
        cellId: row.cell_id,
        selected,
        dbzMax: attrs.dbz_max ?? null,
      })
      features.push(marker)

      const chain = trackChain(attrs)
      const toMap = ([x, y]: [number, number]) => transform([x, y], projCode, 'EPSG:3857')
      if (chain.past.length > 0 && trackVis.pastVisible(row.cell_id)) {
        const pts = chain.past.map(toMap)
        const line = new Feature(new LineString([...pts, pos]))
        line.set('f4', 'past' satisfies OverlayFeatureKind)
        const dots = new Feature(new MultiPoint(pts))
        dots.set('f4', 'pastDot' satisfies OverlayFeatureKind)
        features.push(line, dots)
      }
      if (chain.forecast.length > 0 && trackVis.futureVisible(row.cell_id)) {
        const pts = chain.forecast.map(toMap)
        const line = new Feature(new LineString([pos, ...pts]))
        line.set('f4', 'forecast' satisfies OverlayFeatureKind)
        const crosses = new Feature(new MultiPoint(pts))
        crosses.set('f4', 'forecastDot' satisfies OverlayFeatureKind)
        features.push(line, crosses)
      }
    }
    else if (row.kind === 'meso') {
      const attrs = mesoAttrs(row.attrs)
      const radiusM = (attrs.radius_km ?? 5) * 1000
      const circle = circular([row.lon, row.lat], radiusM, 64)
        .transform('EPSG:4326', 'EPSG:3857')
      const ring = new Feature(circle)
      ring.setProperties({
        f4: 'meso' satisfies OverlayFeatureKind,
        severe: (attrs.strength_rank ?? 0) >= MESO_SEVERE_RANK,
        stormId: attrs.storm_id ?? null,
      })
      features.push(ring)

      if (attrs.tvs === true) {
        const tvs = new Feature(new Point(fromLonLat([row.lon, row.lat])))
        tvs.set('f4', 'tvs' satisfies OverlayFeatureKind)
        features.push(tvs)
      }
    }
  }
  return features
}

const styleCache = new Map<string, Style>()
const styleArrCache = new Map<string, Style[]>()

function cached(key: string, make: () => Style): Style {
  let style = styleCache.get(key)
  if (!style) {
    style = make()
    styleCache.set(key, style)
  }
  return style
}

function cachedArr(key: string, make: () => Style[]): Style[] {
  let styles = styleArrCache.get(key)
  if (!styles) {
    styles = make()
    styleArrCache.set(key, styles)
  }
  return styles
}

const cellIconCache = new Map<string, Icon>()

/**
 * Circunferencia + X en un solo canvas → un solo `Icon`. Antes eran 2-3
 * `Style` separados con `image` cada uno; con declutter activo, OL solo
 * pinta UN `image` por feature del grupo — el resto se descartaba según
 * el orden del índice espacial, que cambia con el zoom (por eso el marker
 * alternaba entre círculo y X, y la X entre blanca/azul según cuál ganara).
 *
 * Compartido con utils/map/mosaic-cells-layer.ts (P5): la simbología de celda
 * es la MISMA en las dos vistas — el mosaico solo cambia el color de la
 * etiqueta (por sitio de origen), nunca el marker.
 */
export function cellIcon(radiusKey: number, selected: boolean, theme: OverlayTheme = DARK_OVERLAY_THEME): Icon {
  const key = `${theme.tone}|${radiusKey}|${selected}`
  let icon = cellIconCache.get(key)
  if (!icon) {
    const strokeWidth = 2
    const haloExtra = theme.cellHalo ? 2 : 0 // cada lado del trazo
    const pad = strokeWidth + 1 + haloExtra
    const size = Math.ceil((radiusKey + pad) * 2)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const c = size / 2

    const xr = radiusKey * 0.6
    const drawCross = () => {
      ctx.beginPath()
      ctx.moveTo(c - xr, c - xr)
      ctx.lineTo(c + xr, c + xr)
      ctx.moveTo(c - xr, c + xr)
      ctx.lineTo(c + xr, c - xr)
      ctx.stroke()
    }

    // halo primero (más ancho), después el trazo azul marino encima
    if (theme.cellHalo) {
      ctx.lineWidth = strokeWidth + haloExtra * 2
      ctx.lineCap = 'round'
      ctx.strokeStyle = theme.cellHalo
      ctx.beginPath()
      ctx.arc(c, c, radiusKey, 0, 2 * Math.PI)
      ctx.stroke()
      drawCross()
      ctx.lineCap = 'butt'
    }

    ctx.lineWidth = strokeWidth
    ctx.strokeStyle = TRACK_NAVY
    ctx.beginPath()
    ctx.arc(c, c, radiusKey, 0, 2 * Math.PI)
    if (selected) {
      ctx.fillStyle = theme.cellSelectedFill
      ctx.fill()
    }
    ctx.stroke()
    drawCross()

    icon = new Icon({ img: canvas, size: [size, size] })
    cellIconCache.set(key, icon)
  }
  return icon
}

function cellStyle(cellId: string | null, selected: boolean, dbzMax: number | null, theme: OverlayTheme): Style {
  const radius = dbzToRadius(dbzMax)
  const radiusKey = Math.round(radius)
  return cached(`${theme.tone}|cell|${cellId ?? ''}|${selected}|${radiusKey}`, () =>
    new Style({
      // el marker de la celda SIEMPRE gana el declutter frente a los puntos
      // de su propia trayectoria (pastDot/forecastDot caen justo al lado —
      // sin zIndex, declutter elegía cuál de los dos pintar según el orden
      // del índice espacial, y a veces tapaba la celda misma)
      zIndex: 10,
      image: cellIcon(radiusKey, selected, theme),
      text: new Text({
        text: cellId ?? '',
        font: 'bold 11px ui-monospace, monospace',
        fill: new Fill({ color: TRACK_NAVY }),
        stroke: new Stroke({ color: theme.labelHalo, width: 3 }),
        offsetY: -14,
      }),
    }))
}

/** styleFunction de la VectorLayer del overlay */
export function overlayStyle(
  feature: { get(key: string): unknown },
  theme: OverlayTheme = DARK_OVERLAY_THEME,
): Style | Style[] {
  const halo = theme.labelHalo
  const t = theme.tone
  const kind = feature.get('f4') as OverlayFeatureKind
  switch (kind) {
    case 'cell':
      return cellStyle(
        feature.get('cellId') as string | null,
        feature.get('selected') === true,
        feature.get('dbzMax') as number | null,
        theme,
      )
    case 'past':
      return cachedArr(`${t}|past`, () => [
        new Style({
          stroke: new Stroke({ color: halo, width: 6, lineDash: [3, 6] }),
        }),
        new Style({
          stroke: new Stroke({ color: TRACK_NAVY, width: 2.5, lineDash: [3, 6] }),
        }),
      ])
    case 'pastDot':
      // un solo Style (mismo motivo que cellStyle: declutter descarta el 2º
      // Style con imagen en el mismo punto)
      return cached(`${t}|pastDot`, () =>
        new Style({
          zIndex: 1, // cede el declutter al marker de la celda (ver cellStyle)
          image: new CircleStyle({
            radius: 4.5,
            fill: new Fill({ color: '#000000' }),
            stroke: new Stroke({ color: halo, width: 2 }),
          }),
        }))
    case 'forecast':
      return cachedArr(`${t}|forecast`, () => [
        new Style({
          stroke: new Stroke({ color: halo, width: 6 }),
        }),
        new Style({
          stroke: new Stroke({ color: TRACK_NAVY, width: 2.5 }),
        }),
      ])
    case 'forecastDot':
      // radius2:0 colapsa el relleno a área cero (4 puntas degeneradas) —
      // lo único que pinta píxeles es el stroke, así que el color visible
      // de la cruz es el stroke, no el fill (confirmado: con fill negro +
      // stroke blanco la cruz se veía blanca, no negra)
      return cached(`${t}|forecastDot`, () =>
        new Style({
          zIndex: 1, // cede el declutter al marker de la celda (ver cellStyle)
          image: new RegularShape({
            points: 4,
            radius: 8,
            radius2: 0,
            angle: Math.PI / 4,
            stroke: new Stroke({ color: '#000000', width: 3 }),
          }),
        }))
    case 'meso': {
      const severe = feature.get('severe') === true
      return cached(`${t}|meso|${severe}`, () =>
        new Style({
          stroke: new Stroke({
            color: severe ? SEVERE_COLOR : MESO_COLOR,
            width: severe ? 3 : 2,
          }),
        }))
    }
    case 'tvs':
      return cached(`${t}|tvs`, () =>
        new Style({
          image: new RegularShape({
            points: 3,
            radius: 8,
            rotation: Math.PI, // triángulo invertido: convención TVS
            fill: new Fill({ color: SEVERE_COLOR }),
            stroke: new Stroke({ color: theme.tvsOutline, width: 1 }),
          }),
        }))
  }
}
