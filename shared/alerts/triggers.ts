// Disparadores de alerta: funciones PURAS sobre un volumen ya cargado.
//
// Ni red, ni reloj, ni base de datos: entran filas y una regla, salen impactos.
// El tick (`server/plugins/alert-engine.ts`) es quien lee, quien aplica el
// intervalo mínimo / las horas de silencio / el tope diario, y quien envía.
//
// Qué NO se usa aquí, y por qué:
//   - `movement_deg`. D25 dedujo su convención («desde») de las grabaciones y
//     sigue pendiente del experto. Equivocarse son 180°, es decir, una alerta
//     que dice «se aleja» cuando se acerca. La trayectoria sale de los puntos
//     de `forecast`, que son posiciones ABSOLUTAS y no admiten esa ambigüedad.
//     `movement_kt` (magnitud, inequívoca) sí se usa, solo para la ETA.
//   - `kind === 'tvs'`. Está en el enum del contrato pero no fluye: en las 452
//     filas grabadas solo hay `storm_cell` y `meso`. La señal real de TVS es
//     `attrs.tvs === true` sobre una fila `meso` (ver `MesoAttrs`).
import type { AlertRule, AlertTrigger, Phenomenon } from '../contract'
import { mesoAttrs, stormCellAttrs } from '../contract'
import { trackChain } from '../overlay/tracks'
import type { LatLon } from './geo'
import { distanceKm } from './geo'

/** Convierte un punto AEQD del radar (metros) a [lon, lat]. La inyecta el
 *  llamador: `proj4` no entra en `shared/` y así el test no necesita proj4. */
export type ToLonLat = (xM: number, yM: number) => [number, number]

export interface EvaluateInput {
  rule: AlertRule
  siteId: string
  volTime: string
  /** Filas del volumen, ya parseadas (`attrs` como objeto). */
  phenomena: Phenomenon[]
  /** Proyector AEQD del sitio. Sin él, `forecast_entry` no se evalúa. */
  toLonLat?: ToLonLat | null
}

export interface AlertHitDraft {
  trigger: AlertTrigger
  subjectKey: string
  cellId: string | null
  facts: Record<string, number | string | null>
}

/** Centro de la regla, o null si la regla no tiene geometría de punto. */
function ruleCenter(rule: AlertRule): LatLon | null {
  return rule.lat != null && rule.lon != null ? { lat: rule.lat, lon: rule.lon } : null
}

/**
 * ¿Entra esta fila en el ámbito de la regla?
 *
 * `scope: 'site'` cubre el radar entero: no hay filtro de distancia, y por eso
 * una regla de sitio con `cell_dbz` puede avisar de una celda a 400 km. Es lo
 * que el usuario pidió («radar completo»), no un descuido.
 *
 * `scope: 'point'` exige geometría; sin lat/lon no entra NADA (el esquema ya lo
 * impide al crear la regla, esto es la red de seguridad del evaluador).
 */
function inScope(rule: AlertRule, p: Phenomenon): { ok: boolean, distanceKm: number | null } {
  if (rule.scope === 'site') return { ok: rule.siteId === p.site_id, distanceKm: null }

  const center = ruleCenter(rule)
  if (!center) return { ok: false, distanceKm: null }
  // Una regla de punto puede además acotarse a un sitio.
  if (rule.siteId && rule.siteId !== p.site_id) return { ok: false, distanceKm: null }

  const d = distanceKm(center, { lat: p.lat, lon: p.lon })
  return { ok: d <= rule.radiusKm, distanceKm: d }
}

const round1 = (n: number): number => Math.round(n * 10) / 10

/**
 * Impactos de una regla sobre un volumen.
 *
 * `subjectKey` identifica AL SUJETO, no al evento: junto con `vol_time` es lo
 * que la UNIQUE de `viewer.alert_events` usa para no avisar dos veces de la
 * misma celda en el mismo volumen.
 */
export function evaluateVolume(input: EvaluateInput): AlertHitDraft[] {
  const { rule, phenomena } = input
  const hits: AlertHitDraft[] = []
  if (!rule.enabled) return hits

  const t = rule.triggers

  for (const p of phenomena) {
    const scope = inScope(rule, p)
    if (!scope.ok) continue
    const key = (id: string | null): string => `${p.site_id}:${id ?? 'sin-id'}`

    if (p.kind === 'meso') {
      const a = mesoAttrs(p.attrs)

      // TVS primero: si una fila lleva TVS, el mesociclón es ruido al lado.
      if (t.tvs.enabled && a.tvs === true) {
        hits.push({
          trigger: 'tvs',
          subjectKey: key(p.cell_id),
          // Para el deep link hace falta la CELDA, no el mesociclón: el
          // `?cell=` del viewer espera un cell_id del NST (ver MesoAttrs).
          cellId: a.storm_id ?? null,
          facts: {
            mesoId: p.cell_id,
            stormId: a.storm_id ?? null,
            rank: a.strength_rank ?? null,
            distanceKm: scope.distanceKm == null ? null : round1(scope.distanceKm),
          },
        })
      }
      else if (t.meso.enabled && (a.strength_rank ?? 0) >= t.meso.minRank) {
        hits.push({
          trigger: 'meso',
          subjectKey: key(p.cell_id),
          cellId: a.storm_id ?? null,
          facts: {
            mesoId: p.cell_id,
            stormId: a.storm_id ?? null,
            rank: a.strength_rank ?? null,
            distanceKm: scope.distanceKm == null ? null : round1(scope.distanceKm),
          },
        })
      }
      continue
    }

    if (p.kind !== 'storm_cell') continue
    const a = stormCellAttrs(p.attrs)
    // `dbz_max` puede FALTAR: el GAB de NST pagina de a 6 (D22). Una celda sin
    // dBZ no dispara un umbral de dBZ; callar es correcto, inventar un 0 no.
    const dbz = a.dbz_max

    if (t.cellDbz.enabled && dbz != null && dbz >= t.cellDbz.minDbz) {
      hits.push({
        trigger: 'cell_dbz',
        subjectKey: key(p.cell_id),
        cellId: p.cell_id,
        facts: {
          dbz,
          heightKft: a.dbz_max_height_kft ?? null,
          distanceKm: scope.distanceKm == null ? null : round1(scope.distanceKm),
        },
      })
    }
  }

  // `forecast_entry` necesita la geometría del punto y el proyector del sitio,
  // así que va aparte del bucle de ámbito: aquí la celda está FUERA del radio.
  if (t.forecastEntry.enabled && rule.scope === 'point' && input.toLonLat) {
    hits.push(...forecastEntries(input, input.toLonLat))
  }

  return hits
}

/**
 * Celdas cuyo PRONÓSTICO entra en el radio sin estar ya dentro.
 *
 * El criterio es una transición de geometría, no de intensidad: dispara cuando
 * la posición actual queda fuera y algún punto de `forecast` cae dentro. Una
 * celda ya dentro del radio es trabajo de `cell_dbz`, no de este disparador;
 * si no, cada volumen de una tormenta encima del punto avisaría dos veces.
 */
function forecastEntries(input: EvaluateInput, toLonLat: ToLonLat): AlertHitDraft[] {
  const { rule, phenomena } = input
  const center = ruleCenter(rule)
  if (!center) return []
  const minDbz = rule.triggers.forecastEntry.minDbz
  const out: AlertHitDraft[] = []

  for (const p of phenomena) {
    if (p.kind !== 'storm_cell') continue
    if (rule.siteId && rule.siteId !== p.site_id) continue

    const a = stormCellAttrs(p.attrs)
    if (a.dbz_max == null || a.dbz_max < minDbz) continue

    const nowKm = distanceKm(center, { lat: p.lat, lon: p.lon })
    if (nowKm <= rule.radiusKm) continue // ya dentro: no es una entrada

    const { forecast } = trackChain(a)
    if (forecast.length === 0) continue

    // Primer punto pronosticado dentro del radio (los puntos vienen
    // cercano→lejano, así que el primero que entra es el más temprano).
    let entry: LatLon | null = null
    for (const [xM, yM] of forecast) {
      const [lon, lat] = toLonLat(xM, yM)
      if (distanceKm(center, { lat, lon }) <= rule.radiusKm) {
        entry = { lat, lon }
        break
      }
    }
    if (!entry) continue

    // ETA: distancia de la posición ACTUAL al punto de entrada ÷ velocidad.
    // Recorrido real a lo largo del track, no una resta de radios: restar
    // distancias al centro solo coincide si la celda viaja justo hacia él.
    // Sin `movement_kt` se avisa SIN ETA en vez de inventar una.
    const travelKm = distanceKm({ lat: p.lat, lon: p.lon }, entry)
    const ktToKmh = 1.852
    const etaMin = a.movement_kt != null && a.movement_kt > 0
      ? Math.max(0, Math.round((travelKm / (a.movement_kt * ktToKmh)) * 60))
      : null

    out.push({
      trigger: 'forecast_entry',
      subjectKey: `${p.site_id}:${p.cell_id ?? 'sin-id'}`,
      cellId: p.cell_id,
      facts: {
        dbz: a.dbz_max,
        distanceKm: round1(nowKm),
        etaMin,
        speedKt: a.movement_kt ?? null,
      },
    })
  }

  return out
}
