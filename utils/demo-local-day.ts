// Selector de volúmenes del demo en la hora que el usuario ve en el visor (pref `clock`).
// El catálogo de lamula-jobs trabaja por día UTC y devuelve horas ISO con offset
// ("2026-12-25T15:32:43+00:00"); un día local cruza hasta dos días UTC, así que se piden
// los días UTC que lo tocan y se filtra por la fecha local. `tz` undefined = zona del navegador.

const DAY_MS = 86_400_000

/** 'YYYY-MM-DD' del instante en la zona dada. */
export function localDate(epochMs: number, tz?: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(epochMs)
}

/** Días UTC ('YYYY-MM-DD', ascendentes) con algún instante cuya fecha en `tz` es `day`. */
export function utcDaysForLocalDay(day: string, tz?: string): string[] {
  const base = Date.parse(`${day}T00:00:00Z`)
  const out: string[] = []
  for (const d of [-1, 0, 1]) {
    const start = base + d * DAY_MS
    const first = localDate(start, tz)
    const last = localDate(start + DAY_MS - 1, tz)
    if (first <= day && day <= last) out.push(new Date(start).toISOString().slice(0, 10))
  }
  return out
}

/** 'HH:MM' del instante ISO (con offset) en la zona dada. */
export function hhmm(iso: string, tz?: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(Date.parse(iso))
}

/** Nombre corto de la zona en ese instante ('GMT-4', 'UTC'): cambia con el horario de verano. */
export function tzShortName(epochMs: number, tz?: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short', timeZone: tz })
    .formatToParts(epochMs).find(p => p.type === 'timeZoneName')?.value ?? ''
}
