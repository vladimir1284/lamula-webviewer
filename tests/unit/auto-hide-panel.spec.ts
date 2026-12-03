// useAutoHidePanel (D58): las tres reglas que salieron de revisar el
// auto-ocultado de los selectores de los chips.
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useAutoHidePanel } from '../../composables/useAutoHidePanel'

function setDesktop(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches, media: query }))
}

function setup() {
  const open = ref(false)
  const panelEl = ref<HTMLElement | null>(null)
  let api!: ReturnType<typeof useAutoHidePanel>
  const wrapper = mount(defineComponent({
    setup() {
      api = useAutoHidePanel(open, panelEl, 4000)
      return () => h('div', { ref: panelEl }, [h('select', { 'data-testid': 'sel' })])
    },
  }), { attachTo: document.body })
  return { open, api, wrapper }
}

describe('useAutoHidePanel', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('en escritorio se cierra a los 4 s de abrir', () => {
    setDesktop(true)
    const { open, api } = setup()
    api.toggle()
    expect(open.value).toBe(true)
    vi.advanceTimersByTime(3999)
    expect(open.value).toBe(true)
    vi.advanceTimersByTime(1)
    expect(open.value).toBe(false)
  })

  it('en móvil no se cierra solo', () => {
    setDesktop(false)
    const { open, api } = setup()
    api.toggle()
    vi.advanceTimersByTime(60_000)
    expect(open.value).toBe(true)
  })

  it('pause detiene el temporizador', () => {
    setDesktop(true)
    const { open, api } = setup()
    api.toggle()
    api.pause()
    vi.advanceTimersByTime(60_000)
    expect(open.value).toBe(true)
  })

  it('un temporizador blando no cierra con el foco dentro (select nativo abierto en táctil)', () => {
    setDesktop(true)
    const { open, api, wrapper } = setup()
    api.toggle()
    ;(wrapper.get('[data-testid="sel"]').element as HTMLSelectElement).focus()
    api.resume()
    vi.advanceTimersByTime(60_000)
    expect(open.value).toBe(true)
  })

  it('tras elegir cierra aunque el foco siga dentro', () => {
    setDesktop(true)
    const { open, api, wrapper } = setup()
    api.toggle()
    ;(wrapper.get('[data-testid="sel"]').element as HTMLSelectElement).focus()
    api.afterChange()
    vi.advanceTimersByTime(4000)
    expect(open.value).toBe(false)
  })

  it('cerrar con toggle cancela el temporizador', () => {
    setDesktop(true)
    const { open, api } = setup()
    api.toggle()
    api.toggle()
    open.value = true
    vi.advanceTimersByTime(60_000)
    expect(open.value).toBe(true)
  })
})
