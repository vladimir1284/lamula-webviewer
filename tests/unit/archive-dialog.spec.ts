import { flushPromises, mount } from '@vue/test-utils'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import ArchivePickerDialog from '~/components/ArchivePickerDialog.vue'
import TimelineRangeBar from '~/components/TimelineRangeBar.vue'
import LmIconButton from '~/components/ui/LmIconButton.vue'
import LmSegmented from '~/components/ui/LmSegmented.vue'
import { syntheticTimes } from '../helpers/archive'

const TIMES = syntheticTimes({ end: '2026-07-11T03:16:49' })
const global = { components: { LmIconButton, LmSegmented } }

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', '') }
})

async function open(props: Record<string, unknown> = {}) {
  const w = mount(ArchivePickerDialog, { props: { load: async () => TIMES, clock: 'utc', ...props }, global })
  ;(w.vm as unknown as { open: () => void }).open()
  await flushPromises()
  const get = (id: string) => w.get(`[data-testid="archive-${id}"]`)
  return { w, get }
}

describe('ArchivePickerDialog', () => {
  it('muestra lo que abarca el archivo y deshabilita las horas sin datos', async () => {
    const { get, w } = await open()
    expect(get('preset-3').attributes('aria-label')).toBe('Últimas 3 h')
    expect(get('coverage').text()).toContain('03:16')
    expect(get('coverage').text()).toContain('UTC')
    expect(get('hour-2026-07-11-3').attributes('disabled')).toBeUndefined()
    expect(get('hour-2026-07-11-4').attributes('disabled')).toBeDefined()
    expect(get('hour-2026-07-11-4').attributes('aria-label')).toContain('sin datos')
    expect(w.findAll('[data-state="partial"]').length).toBeGreaterThan(0)
  })

  it('dos toques cruzando medianoche y aplicar', async () => {
    const { get, w } = await open()
    expect(get('apply').attributes('disabled')).toBeDefined()
    await get('hour-2026-07-10-22').trigger('click')
    expect(get('hint').text()).toBe('Elige la hora final')
    await get('hour-2026-07-11-1').trigger('click')
    expect(get('summary').text()).toMatch(/Verás \d+, una cada/)
    await get('apply').trigger('click')
    const [range] = w.emitted('apply')![0] as [{ from: string, to: string }]
    expect(range.from.slice(0, 13)).toBe('2026-07-10T22')
    expect(range.to.slice(0, 13)).toBe('2026-07-11T01')
    expect(TIMES).toContain(range.from)
    expect(TIMES).toContain(range.to)
  })

  it('una sola parada de tabulación en la rejilla', async () => {
    const { w, get } = await open()
    expect(w.findAll('[data-hour][tabindex="0"]')).toHaveLength(1)
    await get('hour-2026-07-10-22').trigger('click')
    expect(w.findAll('[data-hour][tabindex="0"]')).toHaveLength(1)
  })

  it('las teclas no llegan a la página, que escucha flechas y espacio', async () => {
    const onKey = vi.fn()
    window.addEventListener('keydown', onKey)
    const { w } = await open()
    document.body.appendChild(w.element)
    await w.get('[data-hour][tabindex="0"]').trigger('keydown', { key: 'ArrowRight' })
    await w.get('[data-testid="archive-preset-all"]').trigger('keydown', { key: ' ' })
    expect(onKey).not.toHaveBeenCalled()
    window.removeEventListener('keydown', onKey)
  })

  it('solo ofrece volver al directo cuando hay un intervalo', async () => {
    expect((await open()).w.find('[data-testid="archive-exit"]').exists()).toBe(false)
    const { get, w } = await open({ range: { from: TIMES[0], to: TIMES[9] } })
    await get('exit').trigger('click')
    expect(w.emitted('exit')).toHaveLength(1)
  })

  it('radar sin observaciones: lo dice', async () => {
    const { get } = await open({ load: async () => [] })
    expect(get('empty').text()).toContain('No hay observaciones')
  })
})

describe('TimelineRangeBar', () => {
  const base = { range: { from: TIMES[0]!, to: TIMES.at(-1)! }, all: TIMES.slice(0, 310), times: TIMES.slice(0, 24), detail: false, thinned: true }

  it('dice cuántas de cuántas, y en Detalle qué tramo', async () => {
    const w = mount(TimelineRangeBar, { props: base, global })
    expect(w.get('[data-testid="range-status"]').text()).toBe('24 de 310')
    await w.setProps({ detail: true })
    expect(w.get('[data-testid="range-status"]').text()).toMatch(/^\d\d:\d\d – \d\d:\d\d$/)
  })

  it('sin conmutador si cabe entero', () => {
    const w = mount(TimelineRangeBar, { props: { ...base, thinned: false, all: TIMES.slice(0, 9) }, global })
    expect(w.find('[data-testid="range-view-detail"]').exists()).toBe(false)
    expect(w.get('[data-testid="range-status"]').text()).toBe('9 observaciones')
  })
})
