// Los dos disparadores que NO salen de una fila de `phenomena`.
//
// `lightning` necesita el JSON de descargas de R2 (la base solo guarda
// `strike_count` y el `r2_key`, ver `LightningBucketRow`), y `radar_down` sale
// de `radars.last_seen_at`. Los dos siguen siendo puros: el llamador trae el
// dato y aquí solo se decide.
import type { AlertRule, LightningStrike } from '../contract'
import type { AlertHitDraft } from './triggers'
import { distanceKm } from './geo'

/**
 * Descargas dentro del radio de la regla.
 *
 * Un cubo = un impacto, no una alerta por rayo: el conteo va en los hechos,
 * para el texto. `subjectKey` es el sitio y NO el cubo: con el cubo cada 5
 * minutos habría un sujeto nuevo y el intervalo mínimo no frenaría nada. El
 * cubo ya va en `vol_time`, que es lo que la UNIQUE necesita.
 *
 * Solo aplica a `scope: 'point'`: «rayos en el radar entero» sería un aviso
 * permanente en temporada, sin información.
 */
export function evaluateLightning(
  rule: AlertRule,
  siteId: string,
  strikes: LightningStrike[],
): AlertHitDraft[] {
  if (!rule.enabled || !rule.triggers.lightning.enabled) return []
  if (rule.scope !== 'point') return []
  if (rule.lat == null || rule.lon == null) return []
  if (rule.siteId && rule.siteId !== siteId) return []

  const center = { lat: rule.lat, lon: rule.lon }
  let count = 0
  let nearestKm = Number.POSITIVE_INFINITY

  // `LightningStrike` es la tupla [lon, lat, offset_s] del contrato: el orden
  // es lon primero, como en GeoJSON, NO lat primero.
  for (const [lon, lat] of strikes) {
    const d = distanceKm(center, { lat, lon })
    if (d <= rule.radiusKm) {
      count++
      if (d < nearestKm) nearestKm = d
    }
  }

  if (count < rule.triggers.lightning.minStrikes) return []

  return [{
    trigger: 'lightning',
    subjectKey: siteId,
    cellId: null,
    facts: {
      strikes: count,
      nearestKm: Math.round(nearestKm * 10) / 10,
      radiusKm: rule.radiusKm,
    },
  }]
}

/**
 * Radar sin datos frescos.
 *
 * Dispara en la TRANSICIÓN, no mientras dura el estado: `subjectKey` lleva el
 * `last_seen_at`, así que un radar caído tres días avisa una vez y no cada
 * tick. Cuando vuelve y se cae otra vez, el `last_seen_at` es otro y el aviso
 * es nuevo, que es justo lo que se quiere.
 *
 * `lastSeenAt` nulo (radar que nunca reportó) NO dispara: no es una caída, es
 * un radar que aún no ha empezado, y avisar de eso en cada arranque es ruido.
 */
export function evaluateRadarDown(
  rule: AlertRule,
  siteId: string,
  lastSeenAt: string | null,
  now: Date,
): AlertHitDraft[] {
  if (!rule.enabled || !rule.triggers.radarDown.enabled) return []
  if (rule.siteId && rule.siteId !== siteId) return []
  // Una regla de punto sin sitio vigila «el radar que la sirve»; el llamador
  // decide cuál es. Aquí basta con que el sitio no esté excluido.
  if (!lastSeenAt) return []

  const seen = new Date(`${lastSeenAt.endsWith('Z') ? lastSeenAt : `${lastSeenAt}Z`}`)
  const ageMin = (now.getTime() - seen.getTime()) / 60000
  if (!Number.isFinite(ageMin) || ageMin < rule.triggers.radarDown.minMinutes) return []

  return [{
    trigger: 'radar_down',
    subjectKey: `${siteId}:${lastSeenAt}`,
    cellId: null,
    facts: { ageMin: Math.round(ageMin), lastSeenAt },
  }]
}
