// Texto de las notificaciones, en el idioma del dispositivo.
//
// NO usa vue-i18n: el motor corre en un plugin de Nitro, fuera de Vue y sin
// contexto de petición. Los catálogos son los MISMOS ficheros que la UI
// (`i18n/locales/{es,en}/alerts.json`), importados como JSON, así que
// `scripts/check-i18n.mjs` sigue vigilando la paridad de claves y A2 reusará
// las mismas cadenas en pantalla.
//
// La interpolación es `{clave}` posicional simple. No hay plurales de
// vue-i18n: el `|` es su separador de plurales y aquí no se interpreta, así
// que las cadenas de este namespace no deben usarlo (misma regla que D59).
import esCatalog from '../../i18n/locales/es/alerts.json'
import enCatalog from '../../i18n/locales/en/alerts.json'
import { type AlertHitDraft, alertDeepLink } from '#shared/alerts'
import type { AlertTrigger, PushPayload } from '#shared/contract'

type Catalog = typeof esCatalog

const CATALOGS: Record<string, Catalog> = {
  es: esCatalog,
  en: enCatalog as Catalog,
}

/** `es-419`, `en-US` o null caen al idioma por defecto del proyecto. */
export function resolveLocale(locale: string | null | undefined): 'es' | 'en' {
  const base = (locale ?? '').toLowerCase().split('-')[0]
  return base === 'en' ? 'en' : 'es'
}

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : '')
}

/** Antigüedad en palabras. Minutos hasta 90, luego horas, luego días. */
export function humanAge(minutes: number, cat: Catalog): string {
  const a = cat.alerts.notify.age
  if (minutes < 90) return interpolate(a.minutes, { n: Math.round(minutes) })
  if (minutes < 60 * 36) return interpolate(a.hours, { n: Math.round(minutes / 60) })
  return interpolate(a.days, { n: Math.round(minutes / 1440) })
}

export const catalogFor = (locale: string | null | undefined): Catalog =>
  CATALOGS[resolveLocale(locale)]!

export interface NotificationText {
  title: string
  body: string
}

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null

/**
 * Título y cuerpo de un impacto.
 *
 * Los sufijos de distancia y de ETA son opcionales de verdad: una regla de
 * `scope: 'site'` no tiene distancia, y una celda sin `movement_kt` no tiene
 * ETA (ver `shared/alerts/triggers.ts`). En los dos casos la frase se queda
 * sin esa parte en vez de decir «a null km».
 */
export function notificationText(
  hit: AlertHitDraft,
  siteId: string,
  locale: string | null | undefined,
): NotificationText {
  const cat = catalogFor(locale)
  const n = cat.alerts.notify
  const f = hit.facts

  const distanceKm = num(f.distanceKm)
  const distance = distanceKm == null
    ? ''
    : interpolate(n.distanceSuffix, { km: distanceKm })

  const cell = String(f.stormId ?? hit.cellId ?? f.mesoId ?? n.unknownCell)

  const common = { site: siteId, cell, distance }

  switch (hit.trigger satisfies AlertTrigger) {
    case 'tvs':
      return {
        title: interpolate(n.tvs.title, common),
        body: interpolate(n.tvs.body, common),
      }
    case 'meso':
      return {
        title: interpolate(n.meso.title, common),
        body: interpolate(n.meso.body, { ...common, rank: num(f.rank) ?? '?' }),
      }
    case 'cell_dbz':
      return {
        title: interpolate(n.cell_dbz.title, common),
        body: interpolate(n.cell_dbz.body, { ...common, dbz: num(f.dbz) ?? '?' }),
      }
    case 'forecast_entry': {
      const etaMin = num(f.etaMin)
      return {
        title: interpolate(n.forecast_entry.title, common),
        body: interpolate(n.forecast_entry.body, {
          ...common,
          dbz: num(f.dbz) ?? '?',
          distance_km: distanceKm ?? '?',
          eta: etaMin == null ? '' : interpolate(n.etaSuffix, { min: etaMin }),
        }),
      }
    }
    case 'lightning':
      return {
        title: interpolate(n.lightning.title, { site: siteId }),
        body: interpolate(n.lightning.body, {
          strikes: num(f.strikes) ?? 0,
          radius: num(f.radiusKm) ?? '?',
          nearest: num(f.nearestKm) ?? '?',
        }),
      }
    case 'radar_down':
      return {
        title: interpolate(n.radar_down.title, { site: siteId }),
        body: interpolate(n.radar_down.body, {
          age: humanAge(num(f.ageMin) ?? 0, cat),
        }),
      }
  }
}

/** Lo que se envía al dispositivo. Único camino para avisos y simulaciones. */
export function alertPayload(
  hit: AlertHitDraft,
  siteId: string,
  volTime: string,
  locale: string | null | undefined,
): PushPayload & { tag: string } {
  return {
    ...notificationText(hit, siteId, locale),
    // El libro mayor guarda la URL canónica; al dispositivo se le manda la de
    // su idioma, o tocar el aviso lo sacaría de la interfaz en inglés.
    url: alertDeepLink({
      siteId,
      volTime,
      trigger: hit.trigger,
      cellId: hit.cellId,
      localePrefix: resolveLocale(locale) === 'en' ? '/en' : '',
    }),
    // El `tag` colapsa notificaciones del mismo sujeto en el centro de
    // notificaciones: la segunda sustituye a la primera en vez de apilarse.
    tag: `${hit.trigger}:${hit.subjectKey}`,
  }
}
