// El mapa base sigue al tema salvo elección del usuario (D62).
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import type { BaseMapId } from '#shared/basemaps'
import { chosenBase, loadPrefs, savePrefs } from '~/composables/useViewerPrefs'
import { useThemeState } from '~/composables/useTheme'
import { useThemeBase } from '~/composables/useThemeBase'

const state = new Map<string, ReturnType<typeof ref>>()
vi.stubGlobal('useState', (key: string, init: () => unknown) => {
  if (!state.has(key)) state.set(key, ref(init()))
  return state.get(key)
})

function setTheme(t: 'light' | 'dark') {
  document.documentElement.classList.toggle('dark', t === 'dark')
  useThemeState().resolved.value = t
}

function boot(initial: BaseMapId = 'osm', inUrl = false) {
  const base = ref<BaseMapId>(initial)
  let api!: ReturnType<typeof useThemeBase>
  mount(defineComponent({
    setup() {
      api = useThemeBase({ current: () => base.value, inUrl: () => inUrl, select: (b) => { base.value = b } })
      return () => null
    },
  }))
  api.applyInitialBase()
  return base
}

beforeEach(() => {
  localStorage.clear()
  state.clear()
  document.documentElement.classList.remove('dark')
})

describe('useThemeBase', () => {
  it('sigue al tema al cargar y en cada cambio en caliente', async () => {
    setTheme('dark')
    const base = boot()
    expect(base.value).toBe('carto-dark')
    setTheme('light')
    await nextTick()
    expect(base.value).toBe('osm')
    setTheme('dark')
    await nextTick()
    expect(base.value).toBe('carto-dark')
  })

  it('una elección guardada gana al cargar y al cambiar de tema', async () => {
    savePrefs({ base: 'carto-dark', baseExplicit: true })
    const base = boot()
    expect(base.value).toBe('carto-dark')
    setTheme('dark')
    await nextTick()
    setTheme('light')
    await nextTick()
    expect(base.value).toBe('carto-dark')
  })

  it('?base= manda al cargar aunque app.vue resuelva el tema después', async () => {
    document.documentElement.classList.add('dark') // la deja el script de <head>
    const base = boot('osm', true)
    setTheme('dark')
    await nextTick()
    expect(base.value).toBe('osm')
  })

  it('no toca un mapa que no es el del tema anterior', async () => {
    const base = boot('off', true)
    setTheme('dark')
    await nextTick()
    expect(base.value).toBe('off')
  })
})

describe('chosenBase', () => {
  it('cambiar otra preferencia no convierte el default en elección', () => {
    savePrefs({ units: 'si' })
    expect(chosenBase(loadPrefs())).toBeUndefined()
  })
  it('lo guardado antes de baseExplicit: solo cuentan los que no son default de un tema', () => {
    for (const b of ['osm', 'carto-dark', 'off'] as const) {
      savePrefs({ base: b })
      expect(chosenBase(loadPrefs())).toBeUndefined()
    }
    savePrefs({ base: 'carto-voyager' })
    expect(chosenBase(loadPrefs())).toBe('carto-voyager')
  })
  it('la marca sobrevive a guardar otra cosa', () => {
    savePrefs({ base: 'osm', baseExplicit: true })
    savePrefs({ units: 'si' })
    expect(chosenBase(loadPrefs())).toBe('osm')
  })
})
