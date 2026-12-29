import type { H3Event } from 'h3'
import { AlertsFeedLiveDal } from './alerts-feed'
import { AlertsLiveDal } from './alerts-live'
import { AlertsMemoryDal } from './alerts-memory'
import type { AlertsDal, LatestCellDal } from './alerts-types'
import { getPgClient } from './pg'

let memoryInstance: AlertsMemoryDal | undefined

/**
 * Mismo switch que `useFeedbackDal`: fixture → memoria, resto → Postgres con
 * las credenciales de ESCRITURA. `viewer.*` es el único schema donde este
 * repo escribe (decisión 39).
 */
export function useAlertsDal(event?: H3Event): AlertsDal {
  const config = useRuntimeConfig(event)

  if (config.dalAdapter === 'fixture') {
    memoryInstance ??= new AlertsMemoryDal()
    return memoryInstance
  }

  const host = config.pgHost
  const port = Number(config.pgPort) || 5432
  const database = config.pgDatabase
  const username = config.pgWriteUser || config.pgUser
  const password = config.pgWritePassword || config.pgPassword

  if (!host || !database || !username) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Base de datos de escrituras no configurada',
    })
  }

  return new AlertsLiveDal(getPgClient({ host, port, database, username, password }))
}

/** Feed del pipeline con el rol de LECTURA. En modo fixture no hay feed. */
export function useAlertsFeed(event?: H3Event): LatestCellDal {
  const config = useRuntimeConfig(event)
  const { pgHost: host, pgDatabase: database, pgUser: username, pgPassword: password } = config
  if (config.dalAdapter === 'fixture' || !host || !database || !username) {
    return { latestCell: async () => null }
  }
  const port = Number(config.pgPort) || 5432
  return new AlertsFeedLiveDal(getPgClient({ host, port, database, username, password }))
}
