import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LayersMenu from '~/components/LayersMenu.vue'
import MapToolbar from '~/components/MapToolbar.vue'
import MoreSheet from '~/components/MoreSheet.vue'
import LmIconButton from '~/components/ui/LmIconButton.vue'
import LmSheet from '~/components/ui/LmSheet.vue'
import LmToggleChip from '~/components/ui/LmToggleChip.vue'

const montar = (layers: string[] = []) => mount(LayersMenu, {
  props: { base: 'osm', panelOpen: false, hasPalette: true, opacity: 1, showPalette: true, layers } as never,
  global: { components: { LmSheet, LmIconButton, LmToggleChip, MapToolbar, MoreSheet } },
})
const visibles = (w: ReturnType<typeof montar>) =>
  w.findAll('#reference-chips [data-testid^=layer-toggle-]').map(c => c.attributes('data-testid')!.replace('layer-toggle-', ''))

describe('referencias del menú de capas', () => {
  it('costa, fronteras y ríos salen con el «+» y se vuelven a guardar', async () => {
    const w = montar()
    expect(visibles(w)).toEqual(['rings', 'radials', 'grid'])
    const more = w.get('[data-testid=reference-more-toggle]')
    await more.trigger('click')
    expect(visibles(w)).toEqual(['rings', 'radials', 'grid', 'coast', 'borders', 'rivers'])
    expect(more.attributes('aria-expanded')).toBe('true')
    await more.trigger('click')
    expect(visibles(w)).toHaveLength(3)
  })
  it('una plegada que está encendida se ve, para poder apagarla', () => {
    expect(visibles(montar(['rivers']))).toEqual(['rings', 'radials', 'grid', 'rivers'])
  })
  it('cada una lleva icono', async () => {
    const w = montar()
    await w.get('[data-testid=reference-more-toggle]').trigger('click')
    for (const c of w.findAll('#reference-chips [data-testid^=layer-toggle-]')) expect(c.find('svg path').attributes('d')).toBeTruthy()
  })
})
