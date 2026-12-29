// Tormenta sintética para probar una regla sin esperar al tiempo.
//
// Lo único inventado es la FILA de entrada. A partir de ahí corre lo mismo que
// en producción: `evaluateVolume`, los umbrales de la regla, el texto y el
// enlace. Una simulación con atajos daría verde con el motor roto, que es lo
// que pasó con la prueba de entrega y el bug del `topic`.
//
// Quedan fuera a propósito el intervalo mínimo, el tope diario y el libro
// mayor: son contabilidad de avisos reales y una prueba no debe gastarla.
import proj4 from 'proj4'
import type { AlertHitDraft } from '#shared/alerts'
import type { AlertRule, AlertTriggerConfig, Phenomenon, Radar, SimulationBlock, SimulationInput } from '#shared/contract'
import { distanceKm, evaluateRadarDown, evaluateVolume, inQuietHours } from '#shared/alerts'
import { siteProjector } from './projector'

/** Alcance de los productos de nivel III, en km. */
const RADAR_RANGE_KM = 460
const KM_PER_DEG_LAT = 111.2

const TRIGGER_CONFIG: Record<SimulationInput['trigger'], keyof AlertTriggerConfig> = {
  tvs: 'tvs',
  meso: 'meso',
  cell_dbz: 'cellDbz',
  forecast_entry: 'forecastEntry',
  radar_down: 'radarDown',
}

export interface SimulationDeps {
  radars: Radar[]
  now: Date
  /** Última celda real del sitio: da un enlace a algo que se ve en el mapa. */
  latestCell: (siteId: string) => Promise<{ cellId: string | null, volTime: string } | null>
}

export type Simulated =
  | { fired: false, reason: SimulationBlock }
  | { fired: true, hit: AlertHitDraft, siteId: string, volTime: string }

/** El radar de la regla, o el más cercano a su punto que lo tenga en alcance. */
function radarFor(rule: AlertRule, radars: Radar[]): Radar | null {
  if (rule.siteId) return radars.find(r => r.site_id === rule.siteId) ?? null
  if (rule.lat == null || rule.lon == null) return null
  const center = { lat: rule.lat, lon: rule.lon }
  const [nearest] = radars
    .map(radar => ({ radar, km: distanceKm(center, radar) }))
    .filter(r => r.km <= RADAR_RANGE_KM)
    .sort((a, b) => a.km - b.km)
  return nearest?.radar ?? null
}

export async function simulate(
  rule: AlertRule,
  input: SimulationInput,
  deps: SimulationDeps,
): Promise<Simulated> {
  if (!rule.enabled) return { fired: false, reason: 'rule_disabled' }
  if (!rule.triggers[TRIGGER_CONFIG[input.trigger]].enabled) {
    return { fired: false, reason: 'trigger_disabled' }
  }
  if (inQuietHours(rule.quietHours, deps.now)) return { fired: false, reason: 'quiet_hours' }

  const radar = radarFor(rule, deps.radars)
  if (!radar) return { fired: false, reason: 'no_radar' }
  const siteId = radar.site_id

  if (input.trigger === 'radar_down') {
    const downMs = (rule.triggers.radarDown.minMinutes + 1) * 60_000
    const lastSeen = new Date(deps.now.getTime() - downMs).toISOString().slice(0, 19)
    const [hit] = evaluateRadarDown(rule, siteId, lastSeen, deps.now)
    // El enlace va al último volumen que existe, no a la hora inventada.
    return hit
      ? { fired: true, hit, siteId, volTime: radar.last_seen_at }
      : { fired: false, reason: 'not_matched' }
  }

  const real = await deps.latestCell(siteId)
  const volTime = real?.volTime ?? radar.last_seen_at

  const phenomenon = syntheticPhenomenon(rule, input, radar, real?.cellId ?? null, volTime)
  const hits = evaluateVolume({
    rule,
    siteId,
    volTime,
    phenomena: [phenomenon],
    toLonLat: siteProjector(radar),
  })
  // Con dos disparadores encendidos, la misma celda puede cumplir ambos.
  const hit = hits.find(h => h.trigger === input.trigger)
  return hit
    ? { fired: true, hit, siteId, volTime }
    : { fired: false, reason: 'not_matched' }
}

function syntheticPhenomenon(
  rule: AlertRule,
  input: SimulationInput,
  radar: Radar,
  cellId: string | null,
  volTime: string,
): Phenomenon {
  const center = rule.lat != null && rule.lon != null
    ? { lat: rule.lat, lon: rule.lon }
    : { lat: radar.lat, lon: radar.lon }

  // `forecast_entry` exige una celda FUERA del radio; los demás, dentro.
  const km = input.distanceKm
    ?? (input.trigger === 'forecast_entry' ? rule.radiusKm * 1.5 : rule.radiusKm / 2)
  // Hacia el norte: un grado de latitud mide igual en todas partes.
  const position = { lat: center.lat + km / KM_PER_DEG_LAT, lon: center.lon }
  const t = rule.triggers

  const isMeso = input.trigger === 'tvs' || input.trigger === 'meso'
  const attrs: Record<string, unknown> = isMeso
    ? {
        storm_id: cellId ?? undefined,
        strength_rank: input.rank ?? t.meso.minRank,
        tvs: input.trigger === 'tvs',
      }
    : {
        dbz_max: input.dbz ?? (input.trigger === 'forecast_entry' ? t.forecastEntry.minDbz : t.cellDbz.minDbz),
        movement_kt: 30,
      }

  if (input.trigger === 'forecast_entry') {
    // El contrato da el pronóstico en km AEQD alrededor del radar: su destino
    // es el centro de la regla.
    const [xM, yM] = proj4('EPSG:4326', radar.proj4, [center.lon, center.lat]) as [number, number]
    attrs.forecast = [[xM / 1000, yM / 1000]]
  }

  return {
    site_id: radar.site_id,
    product_code: isMeso ? 141 : 58,
    vol_time: volTime,
    kind: isMeso ? 'meso' : 'storm_cell',
    cell_id: isMeso ? '1' : cellId,
    ...position,
    azimuth_deg: 0,
    range_km: 0,
    attrs,
  } as Phenomenon
}
