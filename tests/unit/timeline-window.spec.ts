import { describe, expect, it } from 'vitest'
import { nextTick, reactive } from 'vue'
import { useTimelineWindow } from '../../composables/useTimelineWindow'
import type { ArchiveRange } from '../../utils/timeline/archive'
import { syntheticTimes } from '../helpers/archive'

const ALL = syntheticTimes({ end: '2026-07-11T03:16:49' })

function setup(n: number, patch: Partial<{ time: string, range: boolean, detail: boolean, frames: number }> = {}) {
  const times = ALL.slice(-n)
  const rows = times.map(t => ({ t, r2_key: t }))
  const s = reactive({
    time: patch.time ?? times[0]!,
    range: (patch.range === false ? null : { from: times[0]!, to: times.at(-1)! }) as ArchiveRange | null,
    detail: patch.detail ?? false,
    frames: patch.frames ?? 12,
  })
  const w = useTimelineWindow({
    rows: () => rows, time: () => s.time, range: () => s.range, detail: () => s.detail, frames: () => s.frames, timeOf: r => r.t,
  })
  const shown = () => w.view.value.map(r => r.t)
  return { s, w, times, shown }
}

describe('useTimelineWindow', () => {
  it('sin intervalo: las últimas N, y nunca más de 24 aunque se pidan 48', () => {
    const { shown, times } = setup(100, { range: false, time: ALL.at(-1), frames: 48 })
    expect(shown()).toEqual(times.slice(-24))
  })

  it('sin intervalo la ventana solo se mueve al salirse de ella', async () => {
    const { s, shown, times } = setup(100, { range: false, time: ALL.at(-1) })
    const before = shown()
    s.time = times.at(-5)!
    await nextTick()
    expect(shown()).toEqual(before)
    s.time = times.at(-20)!
    await nextTick()
    expect(shown().at(-1)).toBe(times.at(-20))
  })

  it('un intervalo que cabe se ve entero y sin conmutador', () => {
    const { w, shown, times } = setup(24)
    expect(w.thinned.value).toBe(false)
    expect(shown()).toEqual(times)
  })

  it('en Resumen, siguiente recorre lo que se ve y se para en el extremo', async () => {
    const { s, w, shown, times } = setup(310)
    expect(w.thinned.value).toBe(true)
    const visited = [s.time]
    for (let next = w.neighbor(1); next; next = w.neighbor(1)) {
      s.time = next
      await nextTick()
      visited.push(next)
    }
    expect(visited).toEqual(shown())
    expect(visited.at(-1)).toBe(times.at(-1))
  })

  it('en Detalle, siguiente alcanza TODAS y la barra nunca pasa de 24', async () => {
    const { s, w, shown, times } = setup(310, { detail: true })
    const visited = [s.time]
    for (let next = w.neighbor(1); next; next = w.neighbor(1)) {
      s.time = next
      await nextTick()
      visited.push(next)
      expect(shown()).toContain(next)
      expect(shown()).toHaveLength(24)
    }
    expect(visited).toEqual(times)
  })

  it('volver de Detalle a Resumen no mueve al usuario de observación', async () => {
    const { s, shown, times } = setup(310, { detail: true })
    s.time = times[137]!
    await nextTick()
    s.detail = false
    await nextTick()
    expect(shown()).toContain(times[137])
    expect(shown().length).toBeLessThanOrEqual(24)
  })

  it('la ventana conserva su identidad si no cambia: rehacerla reconstruiría la animación', async () => {
    const { s, w, shown } = setup(310)
    const before = w.view.value
    s.time = shown()[5]!
    await nextTick()
    expect(w.view.value).toBe(before)
  })

  it('moveTo lleva el tramo exacto, también con cambios encolados y entrando desde Resumen', async () => {
    const { s, w, shown, times } = setup(310)
    w.moveTo({ start: times[100]!, time: times[112]! })
    s.detail = true
    s.time = times[112]!
    await nextTick()
    expect(shown()).toEqual(times.slice(100, 124))
    // la URL aún apunta a la vieja: el tramo no se mueve hasta que llega la suya
    w.moveTo({ start: times[200]!, time: times[212]! })
    s.time = times[113]!
    await nextTick()
    expect(shown()).toEqual(times.slice(100, 124))
    s.time = times[212]!
    await nextTick()
    expect(shown()).toEqual(times.slice(200, 224))
  })
})
