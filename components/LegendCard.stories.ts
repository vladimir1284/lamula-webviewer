import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LegendCard from './LegendCard.vue'
import { n0b } from '../shared/products/defs/n0b'
import { du3 } from '../shared/products/defs/du3'

const meta: Meta<typeof LegendCard> = {
  title: 'Patrones/Tarjeta de leyenda',
  component: LegendCard,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Leyenda de escritorio, abajo a la izquierda. La geometría de la barra no se toca: sale de `legendGeometry()` a través de `MapLegend`, que es la fuente única de pantalla y export (D40). Esto solo la enmarca y añade las palabras y la fila de ambigüedad de rango.',
      },
    },
  },
  render: args => ({
    components: { LegendCard },
    setup: () => ({ args }),
    template: '<div class="relative h-64 w-full bg-lm-canvas"><LegendCard v-bind="args" /></div>',
  }),
}
export default meta
type Story = StoryObj<typeof LegendCard>

export const Reflectividad: Story = {
  args: { palette: n0b.palette, withWords: true, title: 'Reflectividad base (N0B)' },
}

export const SinPalabras: Story = {
  name: 'Producto que no es reflectividad',
  args: { palette: du3.palette, withWords: false, title: 'Acumulado de 3 h (DU3)' },
}
