// Postgres de test: better-sqlite3 con el schema REAL del pipeline y viewer,
// traducido sobre la marcha a sintaxis SQLite donde hace falta.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { PgLike } from '~/server/dal/types'

import lightning from '~/server/dal/fixtures/lightning.json'
import mosaicDomainSites from '~/server/dal/fixtures/mosaic-domain-sites.json'
import mosaicDomains from '~/server/dal/fixtures/mosaic-domains.json'
import mosaicRasters from '~/server/dal/fixtures/mosaic-rasters.json'
import phenomena from '~/server/dal/fixtures/phenomena.json'
import products from '~/server/dal/fixtures/products.json'
import radars from '~/server/dal/fixtures/radars.json'
import rasters from '~/server/dal/fixtures/rasters.json'
import vwp from '~/server/dal/fixtures/vwp.json'
import wind from '~/server/dal/fixtures/wind.json'

const SCHEMA_DIR = join(process.cwd(), 'tests/contract/schema')
const PROPOSED_DIR = join(process.cwd(), 'tests/contract/proposed')
const VIEWER_MIGRATIONS_DIR = join(process.cwd(), 'db/viewer_migrations')

function sqliteCompatible(sql: string): string {
  return sql
    .replaceAll(/CREATE SCHEMA IF NOT EXISTS [a-zA-Z0-9_]+;/gi, '')
    .replaceAll('viewer.', '')
    .replaceAll('BIGSERIAL PRIMARY KEY', 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replaceAll('TIMESTAMPTZ', 'TEXT')
    .replaceAll('JSONB', 'TEXT')
    .replaceAll('now()', 'CURRENT_TIMESTAMP')
    // SQLite no soporta `ADD COLUMN IF NOT EXISTS` (error de sintaxis en "EXISTS").
    // Acá cada test arranca con una base nueva, así que la idempotencia que la
    // migración necesita en Postgres no hace falta: basta con el ADD COLUMN pelado.
    .replaceAll(/ALTER TABLE (\S+)\s+ADD COLUMN IF NOT EXISTS/gi, 'ALTER TABLE $1 ADD COLUMN')
    .replaceAll(/::[a-zA-Z0-9_]+(\[\])?/g, '')
}

export function createContractDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')

  for (const dir of [SCHEMA_DIR, PROPOSED_DIR, VIEWER_MIGRATIONS_DIR]) {
    let names: string[]
    try {
      names = readdirSync(dir).filter(f => f.endsWith('.sql')).sort()
    }
    catch {
      continue
    }
    for (const name of names) {
      const code = sqliteCompatible(readFileSync(join(dir, name), 'utf8'))
      if (code.trim()) {
        db.exec(code)
      }
    }
  }
  return db
}

export function insertRows(db: Database.Database, table: string, rows: Record<string, unknown>[]): void {
  for (const row of rows) {
    const cols = Object.keys(row)
    const stmt = db.prepare(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(c => `@${c}`).join(', ')})`,
    )
    stmt.run(Object.fromEntries(
      cols.map(c => [c, typeof row[c] === 'boolean' ? Number(row[c]) : row[c]]),
    ))
  }
}

/** Postgres (de test) con el schema real sembrado con las MISMAS fixtures del adaptador fixture. */
export function createSeededDb(): Database.Database {
  const db = createContractDb()
  insertRows(db, 'radars', radars)
  insertRows(db, 'products', products)
  insertRows(db, 'rasters', rasters)
  insertRows(db, 'phenomena', phenomena)
  insertRows(db, 'vwp', vwp)
  insertRows(db, 'wind_grids', wind)
  insertRows(db, 'lightning_buckets', lightning)
  insertRows(db, 'mosaic_domains', mosaicDomains)
  insertRows(db, 'mosaic_domain_sites', mosaicDomainSites)
  insertRows(db, 'mosaic_rasters', mosaicRasters)
  return db
}

/** Envuelve better-sqlite3 con la superficie PgLike que usa el adaptador live */
export function asPg(db: Database.Database): PgLike {
  return {
    query: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
      let text = sqliteCompatible(sql)

      // Handle = ANY($1)
      let rewroteAny = false
      if (text.includes('= ANY(')) {
        rewroteAny = true
        const paramIndexMatch = text.match(/=\s*ANY\(\$(\d+)\)/)
        if (paramIndexMatch) {
          const idx = Number(paramIndexMatch[1]) - 1
          const arr = params[idx] as unknown[]
          params = [...params]
          if (Array.isArray(arr) && arr.length > 0) {
            const numArr = arr.map(x => (typeof x === 'string' && !isNaN(Number(x)) ? Number(x) : x))
            const placeholders = numArr.map(() => '?').join(', ')
            text = text.replace(/=\s*ANY\(\$\d+\)/, `IN (${placeholders})`)
            params.splice(idx, 1, ...numArr)
          }
          else {
            text = text.replace(/=\s*ANY\(\$\d+\)/, 'IN (NULL)')
            params.splice(idx, 1)
          }
        }
      }

      // Postgres liga por ÍNDICE ($1 = primer parámetro, aparezca donde
      // aparezca); SQLite liga por POSICIÓN del '?'. Mientras los $n salgan en
      // orden ascendente las dos cosas coinciden, que es por lo que esto pasó
      // desapercibido — pero un `UPDATE ... SET x = $3 ... WHERE id = $1` los
      // desordena y las ligaduras salen cruzadas, en silencio. Aquí se
      // reconstruye la lista en el orden en que aparecen los marcadores.
      //
      // Se salta cuando la rama de `= ANY(` ya metió '?' literales y empalmó la
      // lista de parámetros: ahí los índices ya no corresponden.
      if (!rewroteAny) {
        const order = [...text.matchAll(/\$(\d+)/g)].map(m => Number(m[1]))
        params = order.map(i => params[i - 1])
      }

      text = text.replace(/\$\d+/g, '?')

      // postgres.js acepta un `boolean` para una columna BOOLEAN; better-sqlite3
      // lanza «can only bind numbers, strings, bigints, buffers, and null». La
      // traducción va aquí y no en el DAL: el arnés existe para emular Postgres
      // sobre SQLite, y el DAL debe poder pasar el tipo nativo de la columna.
      params = params.map(v => (typeof v === 'boolean' ? (v ? 1 : 0) : v))

      const isSelectOrReturning = text.trim().toUpperCase().startsWith('SELECT') || text.includes('RETURNING')
      const stmt = db.prepare(text)

      if (isSelectOrReturning) {
        const rows = stmt.all(...params) as Record<string, unknown>[]
        return rows.map((r) => {
          if (r && typeof r === 'object' && 'id' in r && typeof r.id === 'number') {
            return { ...r, id: String(r.id) } as T
          }
          return r as T
        })
      }
      else {
        stmt.run(...params)
        return []
      }
    },
  }
}
