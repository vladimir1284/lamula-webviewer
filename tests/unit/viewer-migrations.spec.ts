// El contenedor no lee .sql de disco, así que el plugin lleva una copia de cada
// migración. Dos copias a mano se separan: esto lo detecta.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const DIR = join(process.cwd(), 'db/viewer_migrations')
const plugin = readFileSync(join(process.cwd(), 'server/plugins/migrate-viewer.ts'), 'utf8')
const embedded = /const MIGRATION_SQL = `([\s\S]*?)`/.exec(plugin)![1]!

/** Sentencias sin comentarios ni diferencias de espaciado. */
const statements = (sql: string): string[] =>
  sql
    .replace(/--.*$/gm, '')
    .split(';')
    .map(s => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

describe('migraciones viewer.*: ficheros y copia embebida', () => {
  const files = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()

  it('dicen lo mismo, en el mismo orden', () => {
    const fromFiles = files
      .flatMap(f => statements(readFileSync(join(DIR, f), 'utf8')))
      // El plugin lo ejecuta aparte y solo si falta el schema.
      .filter(s => !s.startsWith('CREATE SCHEMA'))
    expect(statements(embedded)).toEqual(fromFiles)
  })
})
