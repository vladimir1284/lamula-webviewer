// Evaluador de alertas: la primera pieza de este repo que corre sola.
//
// Se apaga por defecto. Para encenderlo hacen falta TODAS estas condiciones:
//   - `NUXT_ALERTS_ENABLED=1`
//   - el DAL no es el de fixtures (sin Postgres real no hay nada que evaluar)
//   - no es un despliegue demo (`public.demoJob`): ahí la base puede ser de
//     solo lectura y el feedback está apagado
//   - hay credenciales de escritura
//
// Concurrencia: cada tick toma un advisory lock de Postgres y lo suelta al
// terminar. Con dos réplicas, una trabaja y la otra sale sin hacer nada. Es la
// deuda que `server/utils/rate-limit.ts` dejó documentada (su `Map` en memoria
// solo vale con réplica única) y que aquí NO se repite: el estado del
// evaluador vive en la base desde el primer día.
//
// Un fallo solo se loguea. Igual que la migración, este plugin no puede
// impedir que el viewer sirva radar.
import { AlertsLiveDal } from '../dal/alerts-live'
import { AlertsFeedLiveDal } from '../dal/alerts-feed'
import { LiveDal } from '../dal/live'
import { getPgClient } from '../dal/pg'
import { runTick } from '../alerts/engine'
import type { SendResult } from '../alerts/engine'
import { PUSH_GONE_RETENTION_DAYS, resolveVapid, sendPushTo } from '../utils/push'
import { writeHeartbeat } from '../alerts/heartbeat'
import { withAdvisoryLock } from '../alerts/lock'
import { siteProjector } from '../alerts/projector'
import { strikesLoader } from '../alerts/strikes'

/** Cada cuánto corre el tick. Un volumen NEXRAD tarda entre ~2 y ~6 minutos
 *  según el VCP, así que 30 s es holgado y el coste es una consulta indexada. */
const TICK_MS = 30_000

const DAY_MS = 24 * 60 * 60 * 1000

/** Clave del advisory lock. Arbitraria pero fija: dos procesos distintos la
 *  comparten, y no colisiona con nada del pipeline porque este repo es el
 *  único que usa advisory locks en esta base. */
const LOCK_KEY = 865_421_001

export default defineNitroPlugin(() => {
  const config = useRuntimeConfig()

  // El valor llega siempre como string (viene de una variable de entorno);
  // se aceptan las grafías habituales para que un `true` no quede mudo.
  if (!['1', 'true', 'yes'].includes(String(config.alertsEnabled).toLowerCase())) {
    console.debug('[alert-engine] apagado (NUXT_ALERTS_ENABLED != 1)')
    return
  }
  if (config.dalAdapter === 'fixture') {
    console.debug('[alert-engine] dalAdapter=fixture, no arranca')
    return
  }
  if (config.public.demoJob) {
    console.debug('[alert-engine] demoJob=true, no arranca')
    return
  }

  const host = config.pgHost
  const database = config.pgDatabase
  const readUser = config.pgUser
  const writeUser = config.pgWriteUser || config.pgUser

  if (!host || !database || !readUser || !writeUser) {
    console.debug('[alert-engine] Postgres no configurado, no arranca')
    return
  }

  const vapid = resolveVapid(config)
  if (!vapid) {
    // Sin par de claves no hay transporte. Arrancar el tick solo serviría para
    // llenar `alert_events` de avisos que nadie recibe y que la
    // deduplicación impediría re-enviar cuando las claves aparecieran.
    console.warn('[alert-engine] VAPID no configurado, no arranca')
    return
  }

  const port = Number(config.pgPort) || 5432
  const writeDb = getPgClient({
    host,
    port,
    database,
    username: writeUser,
    password: config.pgWritePassword || config.pgPassword,
  })
  const readDb = getPgClient({
    host,
    port,
    database,
    username: readUser,
    password: config.pgPassword,
  })

  const dal = new AlertsLiveDal(writeDb)
  const feed = new AlertsFeedLiveDal(readDb)
  const read = new LiveDal(readDb, config.public.r2BaseUrl || null)

  const send = async (device: Parameters<typeof sendPushTo>[1], payload: { title: string, body: string, url: string, tag: string }): Promise<SendResult> => {
    const result = await sendPushTo(dal, device, payload, vapid)
    // `PushResult` es una unión discriminada: la rama ok no lleva `gone` ni
    // `error`, así que hay que estrecharla antes de aplanarla.
    return result.ok
      ? { ok: true, statusCode: result.statusCode, error: null, gone: false }
      : { ok: false, statusCode: result.statusCode, error: result.error, gone: result.gone }
  }

  const loadStrikes = strikesLoader(config.public.r2BaseUrl)

  let running = false

  let lastPurge = 0
  const purgeIfDue = async (): Promise<void> => {
    if (Date.now() - lastPurge < DAY_MS) return
    lastPurge = Date.now()
    const before = new Date(Date.now() - PUSH_GONE_RETENTION_DAYS * DAY_MS).toISOString()
    const purged = await dal.purgeGoneDevices(before)
    if (purged > 0) console.log(`[alert-engine] ${purged} dispositivos caducados purgados`)
  }

  const tick = async (): Promise<void> => {
    // Guarda en proceso: si un tick se alarga más que el intervalo, el
    // siguiente no se solapa consigo mismo. El advisory lock cubre el caso
    // entre procesos; esto cubre el caso dentro de uno.
    if (running) return
    running = true

    try {
      await withAdvisoryLock(writeDb, LOCK_KEY, async () => {
        const report = await runTick({
          dal,
          feed,
          listRadars: () => read.listRadars(),
          loadStrikes,
          send,
          now: () => new Date(),
          projector: siteProjector,
          log: (message, ...rest) => console.warn(message, ...rest),
        })
        await writeHeartbeat(dal, report, new Date())

        if (report.notified > 0 || report.errors > 0 || report.seeded) {
          console.log('[alert-engine]', JSON.stringify(report))
        }

        await purgeIfDue()
      })
    }
    catch (err) {
      console.error('[alert-engine] tick fallido:', err)
    }
    finally {
      running = false
    }
  }

  const timer = setInterval(() => { void tick() }, TICK_MS)
  // `unref` para no sostener vivo el proceso si Nitro quiere cerrar.
  timer.unref?.()

  console.log(`[alert-engine] activo, tick cada ${TICK_MS / 1000}s`)
})
