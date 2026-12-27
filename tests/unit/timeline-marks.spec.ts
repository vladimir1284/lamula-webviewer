import { describe, expect, it } from 'vitest'
import { pickTimeMarks } from '../../utils/timeline/marks'

const T = (hhmm: string) => Date.parse(`2026-12-27T${hhmm}:00Z`)
const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16)
const base = { startMs: T('16:11'), endMs: T('17:06'), insetPx: 12, leftPx: 44, rightPx: 48, offsetMs: 0 }

describe('pickTimeMarks', () => {
  it('sin medir (SSR) no dibuja ninguna: la hidratación no parpadea', () => {
    expect(pickTimeMarks({ ...base, widthPx: 0 })).toEqual([])
  })

  it('a más ancho, paso más fino; siempre en horas redondas', () => {
    expect(pickTimeMarks({ ...base, widthPx: 270 }).map(hhmm)).toEqual(['16:30', '16:45'])
    expect(pickTimeMarks({ ...base, widthPx: 600 }).map(hhmm)).toEqual(['16:20', '16:30', '16:40', '16:50', '17:00'])
  })

  it('en una pista estrecha no fuerza ninguna', () => {
    expect(pickTimeMarks({ ...base, widthPx: 130 })).toEqual([])
  })

  it('un rótulo derecho más ancho retira la marca que pisaría', () => {
    expect(pickTimeMarks({ ...base, widthPx: 600, rightPx: 140 }).map(hhmm)).toEqual(['16:20', '16:30', '16:40', '16:50'])
  })

  it('redondea en el reloj mostrado, no en UTC (zona de +5:45)', () => {
    const offsetMs = (5 * 60 + 45) * 60_000
    const marks = pickTimeMarks({ ...base, startMs: T('10:02'), endMs: T('16:02'), widthPx: 600, offsetMs })
    expect(marks.length).toBeGreaterThan(2)
    for (const ms of marks) expect(hhmm(ms + offsetMs)).toMatch(/:00$/)
  })

  it('una sola muestra (rango nulo) no divide por cero', () => {
    expect(pickTimeMarks({ ...base, endMs: base.startMs, widthPx: 600 })).toEqual([])
  })
})
