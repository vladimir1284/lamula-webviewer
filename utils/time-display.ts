// Formateo de timestamps del contrato (ISO naive UTC) para display (D28).
// Solo presentación: la URL (shared/url/time-path.ts) y la partición por
// día (shared/contract/time.ts) siguen siempre en UTC. Con clock:'local'
// se usa la zona del navegador; `tz` explícita solo para tests.

import { naiveUtcToEpochMs } from '#shared/contract'

export type ClockPref = 'utc' | 'local'

/** 'HH:MM' en la zona elegida. En UTC es byte-idéntico a iso.slice(11,16). */
export function formatHhmm(iso: string, clock: ClockPref, tz?: string): string {
  if (clock === 'utc') return iso.slice(11, 16)
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: tz,
  }).format(naiveUtcToEpochMs(iso))
}

/**
 * Fecha y hora del timestamp completo por separado (mismos valores que
 * `formatFull`, sin concatenar) — para layouts que dan más peso visual a
 * la hora que a la fecha.
 */
export function formatFullParts(iso: string, clock: ClockPref, tz?: string): { date: string, time: string } {
  if (clock === 'utc') return { date: iso.slice(0, 10), time: `${iso.slice(11)}Z` }
  const epoch = naiveUtcToEpochMs(iso)
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone: tz,
    timeZoneName: 'short',
  }).formatToParts(epoch)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find(p => p.type === type)?.value ?? ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}:${get('second')} ${get('timeZoneName')}`,
  }
}

/**
 * Timestamp completo. En UTC es byte-idéntico al render histórico
 * (`${iso}Z`); en local, 'YYYY-MM-DD HH:MM:SS GMT-4' (Intl short).
 */
export function formatFull(iso: string, clock: ClockPref, tz?: string): string {
  const { date, time } = formatFullParts(iso, clock, tz)
  return clock === 'utc' ? `${date}T${time}` : `${date} ${time}`
}

/**
 * Sufijo para labels cortos de chart: en local la zona ya la declara el
 * caption — no repetirla en cada label.
 */
export function clockSuffix(clock: ClockPref): string {
  return clock === 'utc' ? 'Z' : ''
}

/** Día corto ('28 dic') en la zona elegida: barra de tiempo y selector del
 *  archivo comparten esta función para que no puedan discrepar. */
export function formatDay(iso: string, clock: ClockPref, locale: string, tz?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: clock === 'utc' ? 'UTC' : tz,
  }).format(naiveUtcToEpochMs(iso))
}

/**
 * Etiqueta corta de la zona horaria ('UTC', 'AST', 'GMT-4'…). La hora grande
 * del rediseño (D62) va sin fecha ni segundos, así que la zona tiene que
 * decirse aparte o el usuario no sabe en qué huso está leyendo.
 */
export function zoneLabel(iso: string, clock: ClockPref, tz?: string): string {
  if (clock === 'utc') return 'UTC'
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    timeZoneName: 'short',
  }).formatToParts(naiveUtcToEpochMs(iso))
  return parts.find(p => p.type === 'timeZoneName')?.value ?? ''
}
