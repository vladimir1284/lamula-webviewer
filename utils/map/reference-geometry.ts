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
  /** extremo donde va la etiqueta (borde oeste / sur del recuadro) */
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

/**
 * Retícula cada `step` grados dentro del recuadro que circunscribe el alcance
 * del radar (±range en latitud; en longitud escalado por cos(lat)). Las líneas
 * son rectas en Web Mercator (paralelos y meridianos), así que dos puntos bastan.
 */
export function gridLines(lat: number, lon: number, maxRangeM: number, step: number): GridLine[] {
  if (!(step > 0) || !(maxRangeM > 0)) return []
  const dLat = maxRangeM / 111_320
  const dLon = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.01)
  const south = Math.max(lat - dLat, -85)
  const north = Math.min(lat + dLat, 85)
  const west = lon - dLon
  const east = lon + dLon
  const out: GridLine[] = []
  // `+ 0` normaliza -0; round evita 24.999999 por acumulación
  const snap = (v: number) => Math.round(v / step) * step + 0
  for (let v = Math.ceil(south / step) * step; v <= north + 1e-9; v += step) {
    const value = snap(v)
    out.push({ kind: 'lat', value, from: [west, value], to: [east, value], label: formatLat(value) })
  }
  for (let v = Math.ceil(west / step) * step; v <= east + 1e-9; v += step) {
    const value = snap(v)
    out.push({ kind: 'lon', value, from: [value, south], to: [value, north], label: formatLon(value) })
  }
  return out
}
