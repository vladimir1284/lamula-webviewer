// El tick del evaluador de alertas.
//
// Todas las dependencias entran por parámetro —DAL, feed, radares, reloj,
// emisor— así que el tick se prueba entero sin Postgres, sin red y sin
// esperar 30 segundos. El plugin (`server/plugins/alert-engine.ts`) solo
// decide SI corre y las cablea.
//
// Dos invariantes que no se negocian:
//
//   1. La deduplicación la hace la BASE. `claimEvent` inserta con
//      `ON CONFLICT DO NOTHING` y devuelve null si la fila ya estaba: solo se
//      envía cuando el claim gana. Dos ticks solapados o dos réplicas no
//      pueden avisar dos veces del mismo (regla, disparador, sujeto, volumen).
//   2. La marca de agua va sobre `created_at` (orden de INGESTA), nunca sobre
//      `vol_time`. Un volumen que entra tarde con hora vieja se saltaría con
//      una marca por `vol_time`.
import type { AlertHit, AlertRule, LightningStrike, Phenomenon, Radar } from '#shared/contract'
import type { AlertHitDraft, ToLonLat } from '#shared/alerts'
import { alertDeepLink, evaluateLightning, evaluateRadarDown, evaluateVolume, isSilenced, servingRadar } from '#shared/alerts'
import type { AlertsDal, AlertsFeedDal, PushDevice } from '../dal/alerts-types'
import { alertPayload } from './text'

/** Nombre de la marca de agua en `viewer.alert_cursor`. */
export const PHENOMENA_CURSOR = 'phenomena'

/** Tope de filas por tick. Un cursor muy viejo se pone al día en varios
 *  ticks en vez de cargar 72 h de golpe. */
export const PHENOMENA_BATCH = 500

/**
 * Cuánto hacia atrás se miran los cubos de rayos. Un cubo llega unos 7 minutos
 * después de empezar; el resto es margen para reintentar su JSON. Más viejo ya
 * no es un aviso, es historia.
 */
export const LIGHTNING_WINDOW_MS = 20 * 60 * 1000

const DAY_MS = 24 * 60 * 60 * 1000

export interface SendResult {
  ok: boolean
  statusCode: number | null
  error: string | null
  /** El push service dice que la suscripción ya no existe (404/410). */
  gone: boolean
}

export interface EngineDeps {
  dal: AlertsDal
  feed: AlertsFeedDal
  listRadars: () => Promise<Radar[]>
  /** Descargas de un cubo (JSON inmutable en R2). Lanza si no se pudo leer. */
  loadStrikes: (r2Key: string) => Promise<LightningStrike[]>
  send: (device: PushDevice, payload: { title: string, body: string, url: string, tag: string }) => Promise<SendResult>
  /** Reloj inyectado: los tests no esperan. */
  now: () => Date
  /** Proyector AEQD por sitio. Null para un sitio sin `proj4` utilizable. */
  projector: (radar: Radar) => ToLonLat | null
  log?: (message: string, ...rest: unknown[]) => void
}

export interface TickReport {
  /** Filas del feed leídas en este tick. */
  rows: number
  /** Impactos que superaron la compuerta y ganaron el claim. */
  notified: number
  /** Impactos descartados, por motivo. */
  skipped: { quiet: number, interval: number, cap: number, duplicate: number, noDevice: number }
  errors: number
  cursor: string | null
  /** El primer tick solo siembra la marca; no evalúa nada. */
  seeded: boolean
}

const emptyReport = (): TickReport => ({
  rows: 0,
  notified: 0,
  skipped: { quiet: 0, interval: 0, cap: 0, duplicate: 0, noDevice: 0 },
  errors: 0,
  cursor: null,
  seeded: false,
})

/**
 * Un tick completo: fenómenos nuevos + estado de los radares.
 *
 * Nunca lanza. Un fallo en una regla no puede impedir que las demás se
 * evalúen, ni que la marca de agua avance: si avanzar se bloqueara por un
 * error puntual, el siguiente tick re-evaluaría lo mismo para siempre.
 */
export async function runTick(deps: EngineDeps): Promise<TickReport> {
  const report = emptyReport()

  const rules = await deps.dal.listEnabledRules().catch((err) => {
    deps.log?.('[alert-engine] no se pudieron leer las reglas:', err)
    report.errors++
    return [] as AlertRule[]
  })

  await runPhenomenaPass(deps, rules, report)
  await runLightningPass(deps, rules, report)
  await runRadarDownPass(deps, rules, report)

  return report
}

async function runPhenomenaPass(
  deps: EngineDeps,
  rules: AlertRule[],
  report: TickReport,
): Promise<void> {
  const cursor = await deps.dal.getCursor(PHENOMENA_CURSOR)

  // Primer arranque: se siembra la marca con la fila más reciente del feed y
  // se sale. Sin esto, el primer tick avisaría de todas las celdas de las
  // últimas 72 h de golpe — el peor estreno posible para un producto cuyo
  // mayor riesgo es el ruido.
  if (cursor === null) {
    const latest = await deps.feed.latestPhenomenonCreatedAt()
    if (latest) {
      await deps.dal.setCursor(PHENOMENA_CURSOR, latest, deps.now().toISOString())
      report.cursor = latest
    }
    report.seeded = true
    deps.log?.(`[alert-engine] marca de agua sembrada en ${latest ?? '(feed vacío)'}`)
    return
  }

  const rows = await deps.feed.listPhenomenaSince(cursor, PHENOMENA_BATCH)
  report.rows = rows.length
  report.cursor = cursor
  if (rows.length === 0) return

  // La marca avanza aunque no haya ninguna regla: así, al crear la primera,
  // no se dispara con el historial acumulado desde el arranque.
  const maxCreatedAt = rows.reduce((max, r) => (r.created_at > max ? r.created_at : max), cursor)

  if (rules.length > 0) {
    const radars = await deps.listRadars().catch((err) => {
      deps.log?.('[alert-engine] no se pudieron leer los radares:', err)
      report.errors++
      return [] as Radar[]
    })
    const projectors = new Map<string, ToLonLat | null>()
    for (const radar of radars) projectors.set(radar.site_id, deps.projector(radar))

    for (const [, group] of groupByVolume(rows)) {
      for (const rule of rules) {
        let hits: AlertHitDraft[]
        try {
          hits = evaluateVolume({
            rule,
            siteId: group.siteId,
            volTime: group.volTime,
            phenomena: group.rows,
            toLonLat: projectors.get(group.siteId) ?? null,
          })
        }
        catch (err) {
          deps.log?.(`[alert-engine] fallo evaluando la regla ${rule.id}:`, err)
          report.errors++
          continue
        }

        for (const hit of hits) {
          await dispatch(deps, rule, hit, group.siteId, group.volTime, report)
        }
      }
    }
  }

  await deps.dal.setCursor(PHENOMENA_CURSOR, maxCreatedAt, deps.now().toISOString())
  report.cursor = maxCreatedAt
}

/**
 * Rayos cerca del punto de una regla.
 *
 * Sin marca de agua: cada tick relee una ventana corta. Los cubos de todos los
 * sitios comparten `created_at`, así que una marca tomada a mitad del lote se
 * saltaría el resto; y releer es también el reintento si R2 falló. Repetir no
 * duplica avisos: lo impiden el intervalo mínimo y la UNIQUE.
 */
async function runLightningPass(
  deps: EngineDeps,
  rules: AlertRule[],
  report: TickReport,
): Promise<void> {
  const wanted = rules.filter(r => r.triggers.lightning.enabled && r.scope === 'point')
  if (wanted.length === 0) return

  try {
    const radars = await deps.listRadars()
    // Un solo sitio por regla: los cubos de radares vecinos repiten descargas.
    const bySite = new Map<string, AlertRule[]>()
    for (const rule of wanted) {
      const site = servingRadar(rule, radars)?.site_id
      if (site) bySite.set(site, [...(bySite.get(site) ?? []), rule])
    }
    const since = new Date(deps.now().getTime() - LIGHTNING_WINDOW_MS).toISOString().slice(0, 19)
    const buckets = await deps.feed.listLightningSince([...bySite.keys()], since)

    const strikes = await Promise.allSettled(buckets.map(b => deps.loadStrikes(b.r2_key!)))
    // Del más reciente al más viejo: el primero que avisa cierra el intervalo, y
    // tiene que ser el que cuenta lo que pasa ahora.
    for (const [i, bucket] of buckets.entries()) {
      const loaded = strikes[i]!
      if (loaded.status === 'rejected') {
        deps.log?.(`[alert-engine] no se pudo leer ${bucket.r2_key}:`, loaded.reason)
        report.errors++
        continue
      }
      // El visor pinta las descargas ANTERIORES a la hora del enlace: hace
      // falta el final del cubo, no su inicio.
      const end = new Date(Date.parse(`${bucket.bucket_start}Z`) + bucket.bucket_s * 1000)
        .toISOString().slice(0, 19)
      for (const rule of bySite.get(bucket.site_id) ?? []) {
        for (const hit of evaluateLightning(rule, bucket.site_id, loaded.value)) {
          await dispatch(deps, rule, hit, bucket.site_id, end, report)
        }
      }
    }
  }
  catch (err) {
    deps.log?.('[alert-engine] fallo en el pase de rayos:', err)
    report.errors++
  }
}

/**
 * Radares sin datos frescos.
 *
 * Sin cursor a propósito: el `subjectKey` lleva el `last_seen_at`, así que la
 * UNIQUE de `alert_events` ya convierte un estado continuo en un solo aviso.
 */
async function runRadarDownPass(
  deps: EngineDeps,
  rules: AlertRule[],
  report: TickReport,
): Promise<void> {
  const wanted = rules.filter(r => r.triggers.radarDown.enabled)
  if (wanted.length === 0) return

  const radars = await deps.listRadars().catch((err) => {
    deps.log?.('[alert-engine] no se pudieron leer los radares:', err)
    report.errors++
    return [] as Radar[]
  })

  const now = deps.now()
  // Una regla de punto vigila solo el radar que la sirve: sin esto avisaría de
  // la caída de cualquier radar del catálogo, a miles de kilómetros.
  const served = new Map(wanted.map(rule => [rule.id, servingRadar(rule, radars)?.site_id]))
  for (const radar of radars) {
    for (const rule of wanted) {
      if (served.get(rule.id) !== radar.site_id) continue
      const hits = evaluateRadarDown(rule, radar.site_id, radar.last_seen_at, now)
      for (const hit of hits) {
        // `vol_time` del libro mayor: para este disparador no hay volumen, así
        // que se usa el propio `last_seen_at`. La UNIQUE sigue siendo exacta.
        await dispatch(deps, rule, hit, radar.site_id, radar.last_seen_at, report)
      }
    }
  }
}

interface VolumeGroup {
  siteId: string
  volTime: string
  rows: Phenomenon[]
}

/** Agrupa por (sitio, volumen): un volumen se evalúa entero, no fila a fila. */
function groupByVolume(rows: Array<Phenomenon & { created_at: string }>): Map<string, VolumeGroup> {
  const groups = new Map<string, VolumeGroup>()
  for (const row of rows) {
    const key = `${row.site_id}|${row.vol_time}`
    let group = groups.get(key)
    if (!group) {
      group = { siteId: row.site_id, volTime: row.vol_time, rows: [] }
      groups.set(key, group)
    }
    group.rows.push(row)
  }
  return groups
}

/**
 * Compuerta y envío de UN impacto.
 *
 * El orden importa y es el barato primero: horas de silencio (puro), intervalo
 * mínimo (una consulta), tope diario (otra), y solo entonces el claim, que
 * escribe. Así una regla silenciada no toca la base.
 *
 * Silencio, intervalo y tope NO reclaman el evento. Si lo reclamaran, al
 * levantarse el silencio el sujeto quedaría marcado como ya avisado y la
 * tormenta pasaría en silencio. Descartar sin reclamar hace que el siguiente
 * volumen vuelva a evaluarse, que es lo que el usuario espera.
 */
async function dispatch(
  deps: EngineDeps,
  rule: AlertRule,
  hit: AlertHitDraft,
  siteId: string,
  volTime: string,
  report: TickReport,
): Promise<void> {
  const now = deps.now()

  try {
    if (isSilenced(rule, hit.trigger, now)) {
      report.skipped.quiet++
      return
    }

    const last = await deps.dal.lastFiredAt(rule.id, hit.trigger, hit.subjectKey)
    if (last && now.getTime() - Date.parse(last) < rule.minIntervalS * 1000) {
      report.skipped.interval++
      return
    }

    const since = new Date(now.getTime() - DAY_MS).toISOString()
    // El tope frena el ruido, y un tornado no lo es: sin esta salvedad, veinte
    // avisos de rayos lo dejarían mudo.
    if (hit.trigger !== 'tvs' && await deps.dal.countEventsSince(rule.id, since) >= rule.dailyCap) {
      report.skipped.cap++
      return
    }

    const full: AlertHit = {
      trigger: hit.trigger,
      subjectKey: hit.subjectKey,
      siteId,
      volTime,
      url: alertDeepLink({ siteId, volTime, trigger: hit.trigger, cellId: hit.cellId }),
      facts: hit.facts,
    }

    const claimed = await deps.dal.claimEvent(rule.id, full, now.toISOString())
    if (!claimed) {
      report.skipped.duplicate++
      return
    }

    const device = await deps.dal.getDevice(rule.endpointHash)
    if (!device) {
      // La regla sobrevive a su dispositivo solo si algo falló: hay ON DELETE
      // CASCADE. Se cuenta y se sigue; borrar aquí sería una escritura
      // sorpresa en el camino de envío.
      report.skipped.noDevice++
      return
    }

    const result = await deps.send(device, alertPayload(hit, siteId, volTime, device.locale))

    await deps.dal.recordDelivery(claimed.id, device.endpointHash, {
      httpStatus: result.statusCode,
      error: result.error,
    })

    if (result.ok) {
      report.notified++
    }
    else {
      // Un envío fallido se contaba en `report.errors` y no se escribía en
      // ningún sitio: el informe del tick decía `errors: 1` sin decir de qué,
      // y el motivo solo salía consultando `viewer.alert_deliveries` a mano.
      deps.log?.(
        `[alert-engine] envío fallido ${hit.trigger}/${hit.subjectKey} `
        + `a ${device.endpointHash.slice(0, 8)}: ${result.statusCode ?? 'sin respuesta'} ${result.error ?? ''}`,
      )
      report.errors++
    }
  }
  catch (err) {
    deps.log?.(`[alert-engine] fallo despachando ${hit.trigger}/${hit.subjectKey}:`, err)
    report.errors++
  }
}
