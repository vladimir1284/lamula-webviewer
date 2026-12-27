import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { TIMEBAR_AUTO_HIDE_MS, useTimebar } from '../../composables/useTimebarVisibility'

const KEY = 'lamula:timebar'

function setup(isReady = true) {
  const ready = ref(isReady)
  let api!: ReturnType<typeof useTimebar>
  const wrapper = mount(defineComponent({
    setup() {
      api = useTimebar(ready)
      return () => null
    },
  }))
  return { api, ready, wrapper }
}

describe('useTimebar', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('se pliega sola a los 5 s, sin guardarlo como elección', () => {
    const { api } = setup()
    vi.advanceTimersByTime(TIMEBAR_AUTO_HIDE_MS - 1)
    expect(api.collapsed.value).toBe(false)
    vi.advanceTimersByTime(1)
    expect(api.collapsed.value).toBe(true)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('abierta a mano se queda abierta, también en la próxima visita', () => {
    const { api, wrapper } = setup()
    vi.advanceTimersByTime(TIMEBAR_AUTO_HIDE_MS)
    api.toggle()
    vi.advanceTimersByTime(60_000)
    expect(api.collapsed.value).toBe(false)
    wrapper.unmount()

    const next = setup()
    vi.advanceTimersByTime(60_000)
    expect(next.api.collapsed.value).toBe(false)
  })

  it('cerrada a mano, arranca plegada', () => {
    setup().api.toggle()
    expect(localStorage.getItem(KEY)).toBe('collapsed')
    expect(setup().api.collapsed.value).toBe(true)
  })

  it('los 5 s cuentan desde que la barra se ve', async () => {
    const { api, ready } = setup(false)
    vi.advanceTimersByTime(60_000)
    expect(api.collapsed.value).toBe(false)
    ready.value = true
    await nextTick()
    vi.advanceTimersByTime(TIMEBAR_AUTO_HIDE_MS)
    expect(api.collapsed.value).toBe(true)
  })

  it('usarla la fija; el ratón encima solo aplaza', () => {
    const a = setup().api
    a.hold()
    vi.advanceTimersByTime(60_000)
    expect(a.collapsed.value).toBe(false)

    const b = setup().api
    b.hover(true)
    vi.advanceTimersByTime(60_000)
    expect(b.collapsed.value).toBe(false)
    b.hover(false)
    vi.advanceTimersByTime(TIMEBAR_AUTO_HIDE_MS)
    expect(b.collapsed.value).toBe(true)
  })
})
