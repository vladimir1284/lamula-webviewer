// La pista de la barra de tiempo (D62). Los controles de reproducción, la
// hora y la leyenda viven en TimeSheet y se prueban en time-sheet.spec.ts;
// el seguimiento en vivo se mudó a TimelineMenu (timeline-menu.spec.ts).
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimelineStrip from '../../components/TimelineStrip.vue'

const TIMES = [
  '2026-07-11T03:03:49',
  '2026-07-11T03:06:27',
  '2026-07-11T03:16:49',
]

const BASE_PROPS = {
  times: TIMES,
  current: TIMES[0],
  gaps: [],
  playing: false,
}

describe('TimelineStrip', () => {
  it('un tick (invisible) por vol_time, marca el actual', () => {
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, current: TIMES[1] } })
    const ticks = wrapper.findAll('[data-testid="timeline-tick"]')
    expect(ticks).toHaveLength(3)
    expect(ticks[1]!.attributes('aria-current')).toBe('true')
    expect(ticks[0]!.attributes('aria-current')).toBe('false')
  })

  it('emite select con el vol_time del tick clicado', async () => {
    const wrapper = mount(TimelineStrip, { props: BASE_PROPS })
    await wrapper.findAll('[data-testid="timeline-tick"]')[2]!.trigger('click')
    expect(wrapper.emitted('select')?.at(-1)).toEqual([TIMES[2]])
  })

  it('renderiza una banda por hueco', () => {
    const wrapper = mount(TimelineStrip, {
      props: { ...BASE_PROPS, gaps: [{ after: TIMES[0]!, before: TIMES[1]!, ms: 600_000 }] },
    })
    expect(wrapper.findAll('[data-testid="timeline-gap"]')).toHaveLength(1)
  })

  it('el slider expone el frame actual vía aria-valuetext/valuenow', () => {
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, current: TIMES[1] } })
    const slider = wrapper.get('[data-testid="timeline-slider"]')
    expect(slider.attributes('aria-valuenow')).toBe('1')
    expect(slider.attributes('aria-valuetext')).toBeTruthy()
  })

  it('el teclado del slider mueve de frame y a los extremos (D54)', async () => {
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, current: TIMES[1] } })
    const slider = wrapper.get('[data-testid="timeline-slider"]')
    await slider.trigger('keydown', { key: 'ArrowRight' })
    await slider.trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.emitted('step')).toEqual([[1], [-1]])
    await slider.trigger('keydown', { key: 'Home' })
    await slider.trigger('keydown', { key: 'End' })
    expect(wrapper.emitted('select')?.slice(-2)).toEqual([[TIMES[0]], [TIMES[2]]])
  })

  it('«Ir a ahora» solo aparece cuando la vista se quedó atrás', async () => {
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, current: TIMES[0] } })
    const go = wrapper.get('[data-testid="timeline-go-now"]')
    await go.trigger('click')
    expect(wrapper.emitted('select')?.at(-1)).toEqual([TIMES[2]])

    await wrapper.setProps({ current: TIMES[2] })
    expect(wrapper.find('[data-testid="timeline-go-now"]').exists()).toBe(false)
  })

  it('el «Ir a ahora» de móvil flota sobre la pista y hace lo mismo', async () => {
    // Dos nodos y no uno movido por CSS: en escritorio vive bajo la pista, en
    // la fila de extremos, y en móvil esa fila no existe (costaba 20 px de
    // los 178 que medía la hoja).
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, current: TIMES[0] } })
    await wrapper.get('[data-testid="timeline-go-now-mobile"]').trigger('click')
    expect(wrapper.emitted('select')?.at(-1)).toEqual([TIMES[2]])

    await wrapper.setProps({ current: TIMES[2] })
    expect(wrapper.find('[data-testid="timeline-go-now-mobile"]').exists()).toBe(false)
  })

  it('con hideLive no se ofrece volver al último barrido', () => {
    // Instancia de casos (datos históricos fijos): «ahora» no significa nada.
    const wrapper = mount(TimelineStrip, { props: { ...BASE_PROPS, hideLive: true } })
    expect(wrapper.find('[data-testid="timeline-go-now"]').exists()).toBe(false)
  })

  it('la burbuja con la hora se ve mientras se reproduce', async () => {
    const wrapper = mount(TimelineStrip, { props: BASE_PROPS })
    expect(wrapper.find('[data-testid="timeline-tooltip"]').exists()).toBe(false)
    await wrapper.setProps({ playing: true })
    expect(wrapper.get('[data-testid="timeline-tooltip"]').text()).toBe('03:03')
  })
})
