import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import MapToolbar from '~/components/MapToolbar.vue'
import MoreSheet from '~/components/MoreSheet.vue'
import { setLocaleSpy } from '../setup/i18n'

vi.stubGlobal('useState', (_k: string, init: () => unknown) => ref(init()))

const stubs = {
  LmIconButton: { template: '<button><slot /></button>' },
  LmSheet: { template: '<div><slot /></div>' },
}

beforeEach(() => {
  setLocaleSpy('es')
  setLocaleSpy.mockClear()
})

describe('entrada de idioma en los menús «Más»', () => {
  it('escritorio: rotulada en el idioma de destino y cambia con un clic', async () => {
    const w = mount(MapToolbar, { global: { stubs } })
    await w.get('[data-testid=toolbar-more]').trigger('click')
    const item = w.get('[data-testid=locale-switch]')
    expect(item.text()).toBe('English')
    expect(item.attributes('lang')).toBe('en')
    await item.trigger('click')
    expect(setLocaleSpy).toHaveBeenCalledWith('en')
    expect(w.find('[data-testid=toolbar-more-menu]').exists()).toBe(false)
  })

  it('móvil: lo mismo, y cierra la hoja', async () => {
    const w = mount(MoreSheet, { props: { open: true }, global: { stubs } })
    await w.get('[data-testid=locale-switch-mobile]').trigger('click')
    expect(setLocaleSpy).toHaveBeenCalledWith('en')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('el menú de escritorio no se cierra al tabular entre sus entradas', async () => {
    const w = mount(MapToolbar, { global: { stubs }, attachTo: document.body })
    await w.get('[data-testid=toolbar-more]').trigger('click')
    const menu = w.get('[data-testid=toolbar-more-menu]')
    await menu.trigger('focusout', { relatedTarget: w.get('[data-testid=locale-switch]').element })
    expect(w.find('[data-testid=toolbar-more-menu]').exists()).toBe(true)
    await menu.trigger('focusout', { relatedTarget: document.body })
    expect(w.find('[data-testid=toolbar-more-menu]').exists()).toBe(false)
    w.unmount()
  })
})
