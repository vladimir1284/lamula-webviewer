// Qué radar cubre un punto. Puro.
import type { AlertRule, Radar } from '../contract'
import type { LatLon } from './geo'
import { distanceKm } from './geo'

/** Más allá, el RPG no detecta celdas: la regla no avisaría nunca. */
export const RADAR_MAX_KM = 460
/** Alcance de la detección de mesociclones y tornados, y de la señal fiable. */
export const RADAR_RELIABLE_KM = 230

export function nearestRadar<T extends Pick<Radar, 'lat' | 'lon'>>(
  point: LatLon,
  radars: readonly T[],
): { radar: T, km: number } | null {
  let best: { radar: T, km: number } | null = null
  for (const radar of radars) {
    const km = distanceKm(point, radar)
    if (!best || km < best.km) best = { radar, km }
  }
  return best
}

/** El radar de la regla, o el más cercano a su punto que lo tenga en alcance. */
export function servingRadar(
  rule: Pick<AlertRule, 'siteId' | 'lat' | 'lon'>,
  radars: readonly Radar[],
): Radar | null {
  if (rule.siteId) return radars.find(r => r.site_id === rule.siteId) ?? null
  if (rule.lat == null || rule.lon == null) return null
  const nearest = nearestRadar({ lat: rule.lat, lon: rule.lon }, radars)
  return nearest && nearest.km <= RADAR_MAX_KM ? nearest.radar : null
}
