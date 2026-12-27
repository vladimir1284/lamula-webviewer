// Plano demo (lamula-jobs): LayersMenu sin viento, rayos ni feedback; el resto del menú igual.
//
// D62: el rail de pastillas murió, así que todo se mira con la hoja abierta.
// La hoja es un `<dialog>`, que fuera de un navegador real no se abre sola:
// `showModal()` no está implementado en happy-dom, por eso el test monta el
// componente con `attachTo` y comprueba el árbol, no la visibilidad.
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LayersMenu from '~/components/LayersMenu.vue'
import LmSheet from '~/components/ui/LmSheet.vue'
import LmIconButton from '~/components/ui/LmIconButton.vue'
import LmToggleChip from '~/components/ui/LmToggleChip.vue'
import DayPicker from '~/components/DayPicker.vue'
import MapToolbar from '~/components/MapToolbar.vue'
import MoreSheet from '~/components/MoreSheet.vue'

const base = {
  base: 'dark', panelOpen: false, hasPalette: true, opacity: 1, showPalette: true,
  layers: [], availableDays: [], day: '2017-09-10',
} as never

const global = { components: { LmSheet, LmIconButton, LmToggleChip, DayPicker, MapToolbar, MoreSheet } }

// D62: opinión salió del menú de capas al ⋯. El de escritorio vive dentro de
// un menú que nace cerrado (`v-if`), así que lo que se mira es la copia de la
// hoja móvil, que siempre está en el árbol.
const CONTROLES = ['layer-toggle-wind', 'layer-toggle-lightning', 'menu-feedback-open-mobile']

async function ver(demo: boolean, ids: string[]) {
  const w = mount(LayersMenu, { props: { ...(base as object), demo } as never, global })
  await w.get('[data-testid=layers-menu-toggle]').trigger('click')
  return Object.fromEntries(ids.map(id => [id, w.find(`[data-testid=${id}]`).exists()]))
}

describe('layersMenu en el plano demo', () => {
  it('sin demo muestra viento, rayos y feedback', async () => {
    expect(await ver(false, CONTROLES)).toEqual({
      'layer-toggle-wind': true,
      'layer-toggle-lightning': true,
      'menu-feedback-open-mobile': true,
    })
  })

  it('con demo los oculta y conserva el resto', async () => {
    expect(await ver(true, CONTROLES)).toEqual({
      'layer-toggle-wind': false,
      'layer-toggle-lightning': false,
      'menu-feedback-open-mobile': false,
    })
    // satélite y fenómenos sí existen en el plano demo
    expect(await ver(true, ['sat-toggle', 'layer-toggle-cells'])).toEqual({
      'sat-toggle': true,
      'layer-toggle-cells': true,
    })
  })
})
