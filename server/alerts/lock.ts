// Exclusión entre procesos con un advisory lock de SESIÓN de Postgres.
//
// «De sesión» es la palabra que importa: solo lo suelta la conexión que lo
// tomó. Tomarlo y soltarlo a través del pool reparte las dos consultas entre
// conexiones distintas; el unlock no hace nada (`you don't own a lock`), el
// lock se queda en la primera y los ticks siguientes salen sin evaluar, en
// silencio. Por eso las dos van por una conexión RESERVADA.
import type { PgClient } from '../dal/pg'

export type LockResult<T> = { acquired: false } | { acquired: true, value: T }

/**
 * Ejecuta `fn` con el lock `key` tomado, o devuelve `acquired: false` si lo
 * tiene otro proceso. `fn` usa el pool normal: la conexión reservada solo
 * sostiene el lock.
 */
export async function withAdvisoryLock<T>(
  db: Pick<PgClient, 'reserve'>,
  key: number,
  fn: () => Promise<T>,
): Promise<LockResult<T>> {
  const conn = await db.reserve()
  try {
    const [row] = await conn.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1) AS locked',
      [key],
    )
    if (!row?.locked) return { acquired: false }

    try {
      return { acquired: true, value: await fn() }
    }
    finally {
      await conn.query('SELECT pg_advisory_unlock($1)', [key])
    }
  }
  finally {
    conn.release()
  }
}
