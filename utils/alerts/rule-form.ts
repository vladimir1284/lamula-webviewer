// Lógica pura del formulario de reglas. El borrador ES el `AlertRuleInput` del
// contrato (con `lat`/`lon`/`siteId` aún vacíos), no un tipo paralelo.
import type { AlertRule, AlertRuleInput, Radar } from '#shared/contract'
import { DEFAULT_ALERT_THRESHOLDS, zAlertTriggerConfig } from '#shared/contract'
import { RADAR_MAX_KM, RADAR_RELIABLE_KM, nearestRadar } from '#shared/alerts'

export type RuleDraft = Omit<AlertRuleInput, 'triggers'> & Pick<AlertRule, 'triggers'>

/** La primera regla: tornado y celda intensa a 30 km de un punto por elegir. */
export function newDraft(name: string): RuleDraft {
  return {
    name,
    enabled: true,
    scope: 'point',
    siteId: null,
    lat: null,
    lon: null,
    radiusKm: DEFAULT_ALERT_THRESHOLDS.radiusKm,
    triggers: zAlertTriggerConfig.parse({ cellDbz: { enabled: true } }),
    quietHours: null,
    minIntervalS: DEFAULT_ALERT_THRESHOLDS.minIntervalS,
    dailyCap: DEFAULT_ALERT_THRESHOLDS.dailyCap,
  }
}

export function draftOf(rule: AlertRule): RuleDraft {
  const { id: _id, endpointHash: _hash, ...draft } = structuredClone(rule)
  return draft
}

export const DRAFT_ISSUES = ['name', 'location', 'noRadars', 'uncovered', 'site', 'radius', 'triggers'] as const
export type DraftIssue = (typeof DRAFT_ISSUES)[number]

/** Lo que impide guardar, o null. */
export function draftIssue(draft: RuleDraft, radars: readonly Radar[]): DraftIssue | null {
  if (!draft.name.trim()) return 'name'
  if (draft.scope === 'site') {
    if (!draft.siteId) return 'site'
  }
  else {
    if (draft.lat == null || draft.lon == null) return 'location'
    // Sin catálogo no se puede prometer que algún radar cubra el punto.
    if (radars.length === 0) return 'noRadars'
    if (coverageOf(draft, radars)?.level === 'none') return 'uncovered'
    if (!Number.isFinite(draft.radiusKm) || draft.radiusKm < 1 || draft.radiusKm > 460) return 'radius'
  }
  const t = normalize(draft).triggers
  const some = [t.tvs, t.meso, t.cellDbz, t.forecastEntry, t.lightning, t.radarDown].some(x => x.enabled)
  return some ? null : 'triggers'
}

/** Quita lo que no aplica al ámbito elegido. */
export function normalize(draft: RuleDraft): RuleDraft {
  const site = draft.scope === 'site'
  return {
    ...draft,
    name: draft.name.trim(),
    lat: site ? null : draft.lat,
    lon: site ? null : draft.lon,
    // Una regla de punto escucha a TODOS los radares que la cubren: atarla al
    // más cercano la dejaría ciega justo cuando ese radar se cae.
    siteId: site ? draft.siteId : null,
    triggers: {
      ...draft.triggers,
      // «Celda acercándose» y los rayos se miden contra un punto.
      forecastEntry: { ...draft.triggers.forecastEntry, enabled: !site && draft.triggers.forecastEntry.enabled },
      lightning: { ...draft.triggers.lightning, enabled: !site && draft.triggers.lightning.enabled },
    },
  }
}

export interface Coverage {
  siteId: string
  km: number
  level: 'good' | 'far' | 'none'
}

export function coverageOf(draft: Pick<RuleDraft, 'lat' | 'lon'>, radars: readonly Radar[]): Coverage | null {
  if (draft.lat == null || draft.lon == null) return null
  const nearest = nearestRadar({ lat: draft.lat, lon: draft.lon }, radars)
  if (!nearest) return null
  return {
    siteId: nearest.radar.site_id,
    km: Math.round(nearest.km),
    level: nearest.km > RADAR_MAX_KM ? 'none' : nearest.km > RADAR_RELIABLE_KM ? 'far' : 'good',
  }
}

/** Minutos del día ↔ `HH:MM` de `<input type="time">`. */
export const toClock = (minute: number): string =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

export function fromClock(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value)
  if (!m) return null
  const minute = Number(m[1]) * 60 + Number(m[2])
  return minute < 1440 ? minute : null
}
