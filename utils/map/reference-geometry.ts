// Geometría pura de los overlays de referencia (#21): anillos de rango,
// radiales de azimut y retícula lat/lon. Sin OL: devuelve coordenadas
// geográficas y etiquetas, y la capa (`reference-layer.ts`) las proyecta.
// Todo es función del sitio y del alcance — nada se recalcula por frame.

export type RangeUnits = 'imperial' | 'si'

/** metros por unidad de espaciado: imperial usa millas náuticas (nm), como kt/kft en el resto del viewer */
export const M_PER_NM = 1852

export const RING_STEPS = [25, 50, 100] as const
export const RADIAL_STEPS = [15, 30, 45, 90] as const
export const GRID_STEPS = [0.5, 1, 2, 5] as const

export const REFERENCE_DEFAULTS = { ringStep: 50, radialStep: 30, gridStep: 1 } as const

export function unitLabel(units: RangeUnits): string {
  return units === 'imperial' ? 'nm' : 'km'
}

function unitM(units: RangeUnits): number {
  return units === 'imperial' ? M_PER_NM : 1000
}

export interface Ring {
  radiusM: number
  label: string
}

/** Anillos cada `step` (nm o km según `units`) hasta `maxRangeM`, inclusive si coincide. */
export function ringSpecs(maxRangeM: number, step: number, units: RangeUnits): Ring[] {
  if (!(step > 0) || !(maxRangeM > 0)) return []
  const stepM = step * unitM(units)
  const n = Math.floor(maxRangeM / stepM + 1e-9)
  const out: Ring[] = []
  for (let k = 1; k <= n; k++) out.push({ radiusM: k * stepM, label: `${k * step} ${unitLabel(units)}` })
  return out
}

export interface Radial {
  azimuthDeg: number
  label: string
}

/** Azimuts 0, M, 2M… < 360, sentido horario desde el norte. */
export function radialSpecs(step: number): Radial[] {
  if (!(step > 0) || step > 360) return []
  const out: Radial[] = []
  for (let a = 0; a < 360 - 1e-9; a += step) out.push({ azimuthDeg: a, label: `${a}°` })
  return out
}

export interface GridLine {
  kind: 'lat' | 'lon'
  value: number
  /** extremos sobre el borde de la vista: oeste→este o sur→norte */
  from: [number, number]
  to: [number, number]
  label: string
}

function fmtDeg(v: number): string {
  return Number.isInteger(v) ? String(Math.abs(v)) : Math.abs(v).toFixed(1)
}

export function formatLat(v: number): string {
  return `${fmtDeg(v)}°${v < 0 ? 'S' : v > 0 ? 'N' : ''}`
}

export function formatLon(v: number): string {
  return `${fmtDeg(v)}°${v < 0 ? 'W' : v > 0 ? 'E' : ''}`
}

/** Longitud equivalente en [-180, 180): la vista puede cruzar el antimeridiano. */
function wrapLon(v: number): number {
  return ((((v + 180) % 360) + 360) % 360) - 180
}

/** Pasos a los que se engrosa la retícula al alejarse. */
const COARSE_GRID_STEPS = [1, 2, 5, 10, 15, 30, 45, 90] as const
/** Con menos separación las líneas y sus etiquetas ya no se leen. */
export const MIN_GRID_SPACING_PX = 48
const M_PER_DEG_3857 = 111_319.49

/**
 * Paso que se dibuja de verdad: el elegido, o el siguiente que deje las
 * líneas legibles a esta resolución (m/px de Web Mercator). La retícula cubre
 * toda la vista, así que sin esto alejar el mapa dibujaría cientos de líneas.
 */
export function effectiveGridStep(step: number, resolution: number): number {
  const fits = (s: number) => (s * M_PER_DEG_3857) / resolution >= MIN_GRID_SPACING_PX
  if (fits(step)) return step
  return COARSE_GRID_STEPS.find(s => s > step && fits(s)) ?? 90
}

/** Recuadro geográfico en grados: [oeste, sur, este, norte]. */
export type GeoExtent = [number, number, number, number]

/**
 * Retícula cada `step` grados que cubre `extent` (la vista visible). Las
 * líneas son rectas en Web Mercator (paralelos y meridianos), así que dos
 * puntos bastan.
 */
export function gridLines(extent: GeoExtent, step: number): GridLine[] {
  const [west, rawSouth, east, rawNorth] = extent
  const south = Math.max(rawSouth, -85)
  const north = Math.min(rawNorth, 85)
  if (!(step > 0) || !(east > west) || !(north > south)) return []
  const out: GridLine[] = []
  // multiplicar el índice (y no acumular) evita 24.999999; `+ 0` normaliza -0
  for (let k = Math.ceil(south / step); k * step <= north; k++) {
    const value = k * step + 0
    out.push({ kind: 'lat', value, from: [west, value], to: [east, value], label: formatLat(value) })
  }
  for (let k = Math.ceil(west / step); k * step <= east; k++) {
    const value = k * step + 0
    out.push({ kind: 'lon', value, from: [value, south], to: [value, north], label: formatLon(wrapLon(value)) })
  }
  return out
}
