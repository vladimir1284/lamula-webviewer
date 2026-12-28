// Lógica pura del intervalo del archivo (D65): qué hay disponible, cómo se
// agrupa en días y horas, y cómo se reparte en la barra de tiempo un intervalo
// con más observaciones de las que la barra admite.
//
// Todas las fechas son ISO naive UTC del contrato: su orden lexicográfico ES el
// cronológico, así que se comparan como texto. La zona del usuario solo entra
// al agrupar para mostrar.
import { naiveUtcToEpochMs } from '#shared/contract'
import { isoToPath, pathToIso } from '#shared/url/time-path'
import type { ClockPref } from '../time-display'

/** Tope de observaciones en la barra de tiempo, en cualquier modo. */
export const MAX_BAR_FRAMES = 24
/** Separación entre dos observaciones a partir de la cual falta dato. */
export const ARCHIVE_GAP_MS = 15 * 60_000
/** Un enlace con un intervalo mayor se ignora: el archivo nunca es tan largo. */
export const MAX_RANGE_MS = 96 * 3_600_000

const DAY_MS = 86_400_000

/** Ambos extremos incluidos. */
export interface ArchiveRange {
  from: string
  to: string
}

export function sameRange(a: ArchiveRange | null, b: ArchiveRange | null): boolean {
  return a?.from === b?.from && a?.to === b?.to
}

// ── URL ──────────────────────────────────────────────────────────────────

/** `?from=…&to=…` en el formato compacto del path; null si falta o no vale. */
export function parseRange(from: unknown, to: unknown): ArchiveRange | null {
  if (typeof from !== 'string' || typeof to !== 'string') return null
  const range = { from: pathToIso(from), to: pathToIso(to) }
  if (range.from === null || range.to === null || range.from > range.to) return null
  if (naiveUtcToEpochMs(range.to) - naiveUtcToEpochMs(range.from) > MAX_RANGE_MS) return null
  return range as ArchiveRange
}

/** Ausencia = default: las URLs sin intervalo no cambian. */
export function rangeQueryPatch(range: ArchiveRange | null, detail: boolean): Record<string, string | undefined> {
  return {
    from: range ? isoToPath(range.from) : undefined,
    to: range ? isoToPath(range.to) : undefined,
    detail: range && detail ? '1' : undefined,
  }
}

// ── Carga ────────────────────────────────────────────────────────────────

/** Días UTC (YYYY-MM-DD) que toca el intervalo: la API trabaja por día UTC. */
export function utcDaysOfRange(range: ArchiveRange): string[] {
  const days: string[] = []
  const end = naiveUtcToEpochMs(`${range.to.slice(0, 10)}T00:00:00`)
  for (let ms = naiveUtcToEpochMs(`${range.from.slice(0, 10)}T00:00:00`); ms <= end; ms += DAY_MS) {
    days.push(new Date(ms).toISOString().slice(0, 10))
  }
  return days
}

/** Filas del intervalo, ascendentes, pidiendo sus días en paralelo. */
export async function loadRange<T>(
  range: ArchiveRange,
  loadDay: (day: string) => Promise<T[]>,
  timeOf: (row: T) => string,
): Promise<T[]> {
  const days = await Promise.all(utcDaysOfRange(range).map(loadDay))
  return days.flat().filter((row) => {
    const t = timeOf(row)
    return t >= range.from && t <= range.to
  })
}

/** El instante de `times` más próximo a `t`; null si no hay ninguno. */
export function nearestTime(times: string[], t: string): string | null {
  const target = naiveUtcToEpochMs(t)
  let best: string | null = null
  let bestDiff = Infinity
  for (const time of times) {
    const diff = Math.abs(naiveUtcToEpochMs(time) - target)
    if (diff < bestDiff) {
      best = time
      bestDiff = diff
    }
  }
  return best
}

// ── Reparto en la barra ──────────────────────────────────────────────────

/**
 * Resumen: índices de hasta `max` observaciones repartidas por igual EN EL
 * TIEMPO, no en la lista — el radar escanea más a menudo con lluvia, y repartir
 * por posición amontonaría ahí las muestras. Primera y última siempre entran;
 * un hueco de ingesta puede dejar menos de `max`.
 *
 * `pin` es la observación que se está viendo: si el reparto no la incluye,
 * sustituye a su vecina, para que cambiar de vista no mueva al usuario.
 */
export function overviewIndices(times: string[], pin: string | null = null, max = MAX_BAR_FRAMES): number[] {
  const n = times.length
  if (n <= max) return times.map((_, i) => i)
  const ms = times.map(naiveUtcToEpochMs)
  const start = ms[0]!
  const step = (ms[n - 1]! - start) / (max - 1)
  const picked = new Set<number>()
  let i = 0
  for (let k = 0; k < max; k++) {
    const target = start + k * step
    while (i < n - 1 && Math.abs(ms[i + 1]! - target) <= Math.abs(ms[i]! - target)) i++
    picked.add(i)
  }
  picked.add(0)
  picked.add(n - 1)
  const out = [...picked].sort((a, b) => a - b)

  const pinIdx = pin === null ? -1 : times.indexOf(pin)
  if (pinIdx === -1 || picked.has(pinIdx)) return out
  if (out.length < max) return [...out, pinIdx].sort((a, b) => a - b)
  let victim = 1 // los extremos no se tocan
  for (let k = 1; k < out.length - 1; k++) {
    if (Math.abs(out[k]! - pinIdx) < Math.abs(out[victim]! - pinIdx)) victim = k
  }
  out[victim] = pinIdx
  return out.sort((a, b) => a - b)
}

/**
 * Detalle: primer índice del tramo de `max` consecutivas que contiene a
 * `current`. Mientras siga dentro del tramo anterior no se mueve; al salirse
 * salta al tramo contiguo, y sin tramo anterior se centra.
 */
export function detailStart(n: number, current: number, prev: number | null, max = MAX_BAR_FRAMES): number {
  const clamp = (i: number) => Math.min(Math.max(i, 0), Math.max(n - max, 0))
  if (prev === null) return clamp(current - Math.floor(max / 2))
  if (current >= prev + max) return clamp(current)
  if (current < prev) return clamp(current - max + 1)
  return clamp(prev)
}

// ── Disponibilidad por día y hora ────────────────────────────────────────

export interface ArchiveHour {
  /** 0–23 en la zona mostrada */
  hour: number
  count: number
  /** primera y última observación de la hora; null = sin datos */
  first: string | null
  last: string | null
  /** hay datos, pero también un hueco que empieza o termina en esta hora */
  partial: boolean
}

export interface ArchiveDay {
  /** YYYY-MM-DD en la zona mostrada */
  key: string
  count: number
  hours: ArchiveHour[]
}

/** Función instante → { día, hora } en la zona elegida, con un solo formateador. */
function localParts(clock: ClockPref, tz?: string): (iso: string) => { day: string, hour: number } {
  if (clock === 'utc') return iso => ({ day: iso.slice(0, 10), hour: Number(iso.slice(11, 13)) })
  const fmt = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: tz,
  })
  return (iso) => {
    const parts = fmt.formatToParts(naiveUtcToEpochMs(iso))
    const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? ''
    return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
  }
}

/**
 * Archivo agrupado en días y horas de la zona mostrada: del primer día con
 * datos al último, incluidos los días vacíos de en medio (un corte se ve, no se
 * disimula). En el cambio de hora de otoño las dos «01» caen en la misma celda.
 */
export function groupArchive(times: string[], clock: ClockPref, tz?: string): ArchiveDay[] {
  if (times.length === 0) return []
  const partsOf = localParts(clock, tz)
  const located = times.map(partsOf)
  const days = new Map<string, ArchiveDay>()

  const end = Date.parse(`${located.at(-1)!.day}T00:00:00Z`)
  for (let ms = Date.parse(`${located[0]!.day}T00:00:00Z`); ms <= end; ms += DAY_MS) {
    const key = new Date(ms).toISOString().slice(0, 10)
    days.set(key, {
      key,
      count: 0,
      hours: Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, first: null, last: null, partial: false })),
    })
  }

  let prevCell: ArchiveHour | null = null
  times.forEach((iso, i) => {
    const day = days.get(located[i]!.day)!
    const cell = day.hours[located[i]!.hour]!
    day.count++
    cell.count++
    cell.first ??= iso
    cell.last = iso
    if (prevCell && naiveUtcToEpochMs(iso) - naiveUtcToEpochMs(times[i - 1]!) > ARCHIVE_GAP_MS) {
      prevCell.partial = true
      cell.partial = true
    }
    prevCell = cell
  })
  return [...days.values()]
}

export interface RangeSummary {
  count: number
  durationMs: number
  gaps: number
  /** cuántas se verán a la vez en la barra */
  shown: number
}

export function summarizeRange(times: string[], range: ArchiveRange): RangeSummary {
  const inside = times.filter(t => t >= range.from && t <= range.to)
  let gaps = 0
  for (let i = 1; i < inside.length; i++) {
    if (naiveUtcToEpochMs(inside[i]!) - naiveUtcToEpochMs(inside[i - 1]!) > ARCHIVE_GAP_MS) gaps++
  }
  return {
    count: inside.length,
    durationMs: naiveUtcToEpochMs(range.to) - naiveUtcToEpochMs(range.from),
    gaps,
    shown: overviewIndices(inside).length,
  }
}

/** Duración partida para i18n: minutos hasta 2 h, horas a partir de ahí. */
export function durationParts(ms: number): { unit: 'minutes' | 'hours', n: number } {
  const minutes = Math.round(ms / 60_000)
  return minutes < 120 ? { unit: 'minutes', n: minutes } : { unit: 'hours', n: Math.round(minutes / 60) }
}
