// TimelineMenu (D28/F3, sin cobertura propia hasta D36): único lugar donde
// vive la selección de velocidad tras eliminar el popup flotante duplicado
// de TimelineStrip.vue (ver timeline-strip.spec.ts).
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimelineMenu from '../../components/TimelineMenu.vue'

describe('TimelineMenu', () => {
  it('marca la velocidad activa y emite speed al elegir otra', async () => {
    const wrapper = mount(TimelineMenu, { props: { animationFrames: 12, speed: 1 } })
    wrapper.get('dialog').element.setAttribute('open', '')
    const speed1 = wrapper.get('[data-testid="timeline-menu-speed-1"]')
    expect((speed1.element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('[data-testid="timeline-menu-speed-2"]').setValue(true)
    expect(wrapper.emitted('speed')?.at(-1)).toEqual([2])
  })

  it('emite setPref con animationFrames al cambiar el select', async () => {
    const wrapper = mount(TimelineMenu, { props: { animationFrames: 12, speed: 1 } })
    wrapper.get('dialog').element.setAttribute('open', '')
    await wrapper.get('[data-testid="pref-animation-frames"]').setValue('24')
    expect(wrapper.emitted('setPref')?.at(-1)).toEqual([{ animationFrames: 24 }])
  })

  it('el seguimiento en vivo refleja la prop y emite su cambio (D62)', async () => {
    // El toggle se mudó acá desde la barra de tiempo: «EN VIVO» junto a un
    // dato de hace 10 h era lo que D62 vino a quitar de la vista principal.
    const wrapper = mount(TimelineMenu, { props: { animationFrames: 12, speed: 1, liveRefresh: true } })
    wrapper.get('dialog').element.setAttribute('open', '')
    const checkbox = wrapper.get('[data-testid="live-refresh-toggle"] input')
    expect((checkbox.element as HTMLInputElement).checked).toBe(true)
    await checkbox.setValue(false)
    expect(wrapper.emitted('set-live-refresh')?.at(-1)).toEqual([false])
  })

  it('con hideLive no se ofrece el seguimiento en vivo', () => {
    const wrapper = mount(TimelineMenu, { props: { animationFrames: 12, hideLive: true } })
    wrapper.get('dialog').element.setAttribute('open', '')
    expect(wrapper.find('[data-testid="live-refresh-toggle"]').exists()).toBe(false)
  })

  it('expone open()', () => {
    const wrapper = mount(TimelineMenu, { props: { animationFrames: 12, speed: 1 } })
    expect(typeof (wrapper.vm as { open?: unknown }).open).toBe('function')
  })
})
