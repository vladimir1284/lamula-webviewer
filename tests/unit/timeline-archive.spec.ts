import { describe, expect, it } from 'vitest'
import {
  detailStart,
  durationParts,
  groupArchive,
  loadRange,
  MAX_BAR_FRAMES,
  nearestTime,
  overviewIndices,
  parseRange,
  rangeQueryPatch,
  summarizeRange,
  utcDaysOfRange,
} from '../../utils/timeline/archive'
import { syntheticTimes } from '../helpers/archive'

const TIMES = syntheticTimes({ end: '2026-07-11T03:16:49' })

describe('URL del intervalo', () => {
  it('ida y vuelta por la query', () => {
    const range = { from: '2026-07-10T01:02:03', to: '2026-07-11T03:16:49' }
    const q = rangeQueryPatch(range, true)
    expect(q).toEqual({ from: '20260710T010203', to: '20260711T031649', detail: '1' })
    expect(parseRange(q.from, q.to)).toEqual(range)
  })

  it('sin intervalo no ensucia la URL, ni aunque quede `detail`', () => {
    expect(rangeQueryPatch(null, true)).toEqual({ from: undefined, to: undefined, detail: undefined })
  })

  it.each([
    [undefined, '20260711T031649'],
    ['20260711T031649', undefined],
    ['20260711T031649', '20260710T010203'], // invertido
    ['20261399T000000', '20260711T031649'], // fecha imposible
    ['20250101T000000', '20260711T031649'], // desmesurado: pediría cientos de días
    [['20260710T010203', 'x'], '20260711T031649'], // query repetida
  ])('descarta %s – %s', (from, to) => {
    expect(parseRange(from, to)).toBeNull()
  })
})

describe('carga por días UTC', () => {
  it('pide cada día que toca el intervalo y recorta los extremos, incluidos', async () => {
    const range = { from: '2026-07-10T23:58:00', to: '2026-07-11T00:04:00' }
    expect(utcDaysOfRange(range)).toEqual(['2026-07-10', '2026-07-11'])
    const rows = await loadRange(range, async day => [`${day}T00:04:00`, `${day}T00:05:00`, `${day}T23:58:00`], r => r)
    expect(rows).toEqual(['2026-07-10T23:58:00', '2026-07-11T00:04:00'])
  })

  it('el más cercano', () => {
    expect(nearestTime(['2026-07-11T00:00:00', '2026-07-11T00:10:00'], '2026-07-11T00:06:00')).toBe('2026-07-11T00:10:00')
    expect(nearestTime([], '2026-07-11T00:06:00')).toBeNull()
  })
})

describe('Resumen: nunca más de 24', () => {
  it.each([0, 1, 23, 24])('con %i caben todas', (n) => {
    expect(overviewIndices(TIMES.slice(0, n))).toEqual(Array.from({ length: n }, (_, i) => i))
  })

  it.each([25, 60, 310, TIMES.length])('con %i: máximo 24, extremos incluidos, sin repetir', (n) => {
    const idx = overviewIndices(TIMES.slice(0, n))
    expect(idx.length).toBeLessThanOrEqual(MAX_BAR_FRAMES)
    expect(idx.length).toBeGreaterThan(MAX_BAR_FRAMES / 2)
    expect(idx[0]).toBe(0)
    expect(idx.at(-1)).toBe(n - 1)
    expect(new Set(idx).size).toBe(idx.length)
    expect([...idx].sort((a, b) => a - b)).toEqual(idx)
  })

  it('reparte por tiempo y no por posición', () => {
    // 100 observaciones en la primera hora y 23 en las 23 siguientes
    const dense = Array.from({ length: 100 }, (_, i) => new Date(Date.UTC(2026, 6, 10, 0, 0, i * 36)).toISOString().slice(0, 19))
    const sparse = Array.from({ length: 23 }, (_, i) => new Date(Date.UTC(2026, 6, 10, i + 1)).toISOString().slice(0, 19))
    const idx = overviewIndices([...dense, ...sparse])
    expect(idx.filter(i => i < 100).length).toBeLessThanOrEqual(2)
  })

  it('CUALQUIER observación visible se conserva al pasar a Resumen, sin pasar de 24', () => {
    TIMES.slice(0, 200).forEach((t, i, all) => {
      const idx = overviewIndices(all, t)
      expect(idx).toContain(i)
      expect(idx.length).toBeLessThanOrEqual(MAX_BAR_FRAMES)
      expect(idx[0]).toBe(0)
      expect(idx.at(-1)).toBe(199)
    })
  })
})

describe('Detalle: tramo de 24 que sigue al usuario', () => {
  it('se centra al entrar y respeta los bordes', () => {
    expect(detailStart(310, 100, null)).toBe(88)
    expect(detailStart(310, 3, null)).toBe(0)
    expect(detailStart(310, 309, null)).toBe(286)
  })

  it('avanzando de una en una desde el principio alcanza todas', () => {
    const seen = new Set<number>()
    let start: number | null = null
    for (let i = 0; i < 310; i++) {
      start = detailStart(310, i, start)
      expect(i).toBeGreaterThanOrEqual(start)
      expect(i).toBeLessThan(start + MAX_BAR_FRAMES)
      seen.add(i)
    }
    expect(start).toBe(286)
    for (let i = 309; i >= 0; i--) {
      start = detailStart(310, i, start)
      expect(i >= start! && i < start! + MAX_BAR_FRAMES).toBe(true)
    }
    expect(start).toBe(0)
  })
})

describe('disponibilidad por día y hora', () => {
  it('cada observación cae en una sola hora', () => {
    for (const clock of ['utc', 'local'] as const) {
      const days = groupArchive(TIMES, clock, 'America/Havana')
      expect(days.flatMap(d => d.hours).reduce((n, h) => n + h.count, 0)).toBe(TIMES.length)
      expect(days.reduce((n, d) => n + d.count, 0)).toBe(TIMES.length)
    }
  })

  it('agrupa en la zona mostrada, no en UTC', () => {
    const t = ['2026-07-11T03:16:49'] // 23:16 del día 10 en La Habana
    expect(groupArchive(t, 'utc')[0]!.key).toBe('2026-07-11')
    const [day] = groupArchive(t, 'local', 'America/Havana')
    expect(day!.key).toBe('2026-07-10')
    expect(day!.hours[23]!.first).toBe(t[0])
  })

  it('distingue hora vacía de hora con hueco', () => {
    const [day] = groupArchive(['2026-07-11T01:05:00', '2026-07-11T01:10:00', '2026-07-11T04:50:00', '2026-07-11T04:55:00'], 'utc')
    expect(day!.hours[1]).toMatchObject({ count: 2, partial: true })
    expect(day!.hours[2]).toMatchObject({ count: 0, first: null, partial: false })
    expect(day!.hours[4]).toMatchObject({ count: 2, partial: true })
  })

  it('un día entero sin datos entre dos con datos se ve', () => {
    const days = groupArchive(['2026-07-09T12:00:00', '2026-07-11T12:00:00'], 'utc')
    expect(days.map(d => [d.key, d.count])).toEqual([['2026-07-09', 1], ['2026-07-10', 0], ['2026-07-11', 1]])
  })

  it('el cambio de hora no pierde observaciones ni desordena los extremos', () => {
    // 1 de noviembre de 2026, Nueva York: la 01:xx ocurre dos veces
    const t = Array.from({ length: 36 }, (_, i) => new Date(Date.UTC(2026, 10, 1, 4, i * 10)).toISOString().slice(0, 19))
    const [day] = groupArchive(t, 'local', 'America/New_York')
    expect(day!.hours[1]!.count).toBe(12)
    expect(day!.hours[1]!.first! < day!.hours[1]!.last!).toBe(true)
    expect(day!.count).toBe(36)
  })

  it('sin observaciones no hay días', () => {
    expect(groupArchive([], 'local')).toEqual([])
  })
})

describe('resumen del pie', () => {
  it('cuenta, huecos y cuántas se verán', () => {
    const s = summarizeRange(TIMES, { from: TIMES[0]!, to: TIMES.at(-1)! })
    expect(s.count).toBe(TIMES.length)
    expect(s.gaps).toBe(2)
    expect(s.shown).toBeLessThanOrEqual(24)
  })

  it('duración legible', () => {
    expect(durationParts(50 * 60_000)).toEqual({ unit: 'minutes', n: 50 })
    expect(durationParts(24 * 3_600_000)).toEqual({ unit: 'hours', n: 24 })
  })
})
