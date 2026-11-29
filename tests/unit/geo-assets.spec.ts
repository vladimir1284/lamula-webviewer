import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

// Presupuesto de peso (#22): umbral acordado 500 KB gzip en total.
const NAMES = ['coast', 'borders', 'rivers']
describe('public/geo', () => {
  const raw = NAMES.map(n => readFileSync(`public/geo/${n}.json`))
  it('GeoJSON válido, MultiLineString no vacío', () => {
    for (const buf of raw) {
      const fc = JSON.parse(buf.toString())
      expect(fc.type).toBe('FeatureCollection')
      expect(fc.features[0].geometry.type).toBe('MultiLineString')
      expect(fc.features[0].geometry.coordinates.length).toBeGreaterThan(0)
    }
  })
  it('peso total gzip por debajo de 500 KB', () => {
    const total = raw.reduce((n, b) => n + gzipSync(b).length, 0)
    expect(total).toBeLessThan(500 * 1024)
  })
})
