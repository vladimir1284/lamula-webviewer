import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import TimelineRangeNav from '../../components/TimelineRangeNav.vue'
import { syntheticTimes } from '../helpers/archive'

// cadencia regular: posición en la pista = índice, y las cuentas se leen
const TIMES = Array.from({ length: 101 }, (_, i) =>
  new Date(Date.UTC(2026, 6, 10) + i * 300_000).toISOString().slice(0, 19))

function mountNav(patch: Record<string, unknown> = {}) {
  const w = mount(TimelineRangeNav, {
    props: { times: TIMES, shown: TIMES.slice(20, 44), current: TIMES[25]!, detail: true, ...patch },
  })
  // jsdom no mide: 1000 px, 10 por observación
  vi.spyOn(w.get('[data-testid="range-nav"] > div').element, 'getBoundingClientRect')
    .mockReturnValue({ left: 0, width: 1000 } as DOMRect)
  const nav = w.get('[data-testid="range-nav"]')
  const pointer = (type: string, x: number) => nav.trigger(`pointer${type}`, { clientX: x })
  return { w, nav, pointer }
}

describe('TimelineRangeNav', () => {
  it('Detalle: dice qué tramo del intervalo muestra la barra', () => {
    // la geometría del recuadro usa min()/max(), que jsdom descarta: va en e2e
    const { nav } = mountNav()
    expect(nav.attributes('aria-valuenow')).toBe('20')
    expect(nav.attributes('aria-valuemax')).toBe('77')
    expect(nav.attributes('aria-valuetext')).toMatch(/\d\d:\d\d – \d\d:\d\d$/)
  })

  it('arrastrar mueve al soltar, una sola vez, y conserva el sitio de la observación', async () => {
    const { w, pointer } = mountNav()
    await pointer('down', 300)
    await pointer('move', 400)
    await pointer('move', 500)
    expect(w.emitted('move')).toBeUndefined()
    expect(w.find('[data-testid="range-nav-bubble"]').exists()).toBe(true)
    await pointer('up', 500)
    expect(w.emitted('move')).toEqual([[{ start: TIMES[40], time: TIMES[45] }]])
  })

  it('tocar el recuadro sin arrastrar no mueve nada', async () => {
    const { w, pointer } = mountNav()
    await pointer('down', 210)
    await pointer('up', 210)
    expect(w.emitted('move')).toBeUndefined()
  })

  it('tocar fuera lleva el tramo allí, sin salirse del intervalo', async () => {
    const { w, pointer } = mountNav()
    await pointer('down', 1000)
    await pointer('up', 1000)
    expect(w.emitted('move')).toEqual([[{ start: TIMES[77], time: TIMES[82] }]])
  })

  it('en Resumen, tocar un punto pide esa observación', async () => {
    const { w, pointer } = mountNav({ detail: false, shown: TIMES.filter((_, i) => i % 5 === 0) })
    await pointer('down', 600)
    await pointer('up', 600)
    expect(w.emitted('move')).toEqual([[{ start: TIMES[48], time: TIMES[60] }]])
  })

  it('teclado: mueve el tramo y no deja pasar la flecha a la página', async () => {
    const { w, nav } = mountNav()
    const onKey = vi.fn()
    window.addEventListener('keydown', onKey)
    document.body.appendChild(w.element)
    await nav.trigger('keydown', { key: 'ArrowRight' })
    await nav.trigger('keydown', { key: 'End' })
    window.removeEventListener('keydown', onKey)
    expect(onKey).not.toHaveBeenCalled()
    expect(w.emitted('move')!.map(e => (e[0] as { start: string }).start)).toEqual([TIMES[26], TIMES[77]])
  })

  it('los huecos de todo el intervalo se ven', () => {
    const times = syntheticTimes({ end: '2026-07-11T03:16:49' })
    const { w } = mountNav({ times, shown: times.slice(0, 24), current: times[0] })
    expect(w.findAll('[data-testid="range-nav-gap"]')).toHaveLength(2)
  })
})
