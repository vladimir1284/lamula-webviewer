import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import MapPointCard from './MapPointCard.vue'
import { n0b } from '../shared/products/defs/n0b'
import { du3 } from '../shared/products/defs/du3'

const AMX = { lat: 25.61, lon: -80.41 }
const RASTER = { vcp: 215, el_angle: 0.5 } as never

const meta: Meta<typeof MapPointCard> = {
  title: 'Patrones/Tocar el mapa',
  component: MapPointCard,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'En táctil no hay cursor: un toque fuera de una celda abre esta tarjeta con el dato de ese punto. El cuadro de valor usa el color de la paleta del producto y elige tinta negra o blanca por luminancia, porque la escala de dBZ recorre casi todo el espectro y un color fijo falla en la mitad.',
      },
    },
  },
  args: {
    productDef: n0b,
    raster: RASTER,
    radar: AMX,
    units: 'imperial',
    volTimeLabel: '09:39',
  },
}
export default meta
type Story = StoryObj<typeof MapPointCard>

export const Reflectividad: Story = {
  args: { sample: { lat: 25.9, lon: -80.1, level: 76, value: 38, rangeFolded: false } },
}

export const PosibleGranizo: Story = {
  args: { sample: { lat: 25.9, lon: -80.1, level: 130, value: 62, rangeFolded: false } },
}

export const SinPalabras: Story = {
  name: 'Producto que no es reflectividad',
  args: {
    productDef: du3,
    sample: { lat: 25.9, lon: -80.1, level: 40, value: 1.5, rangeFolded: false },
  },
}

export const AmbiguedadDeRango: Story = {
  args: { sample: { lat: 25.9, lon: -80.1, level: 1, value: null, rangeFolded: true } },
}

export const SinDato: Story = {
  args: { sample: { lat: 25.9, lon: -80.1, level: null, value: null, rangeFolded: false } },
}
