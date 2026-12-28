import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import TimeSheet from './TimeSheet.vue'
import { n0b } from '../shared/products/defs/n0b'

const TIMES = [
  '2026-07-11T03:03:49',
  '2026-07-11T03:09:12',
  '2026-07-11T03:14:35',
  '2026-07-11T03:21:08',
  '2026-07-11T03:28:44',
  '2026-07-11T03:36:02',
  '2026-07-11T03:45:27',
  '2026-07-11T03:53:49',
]

// 24 observaciones de un intervalo de 17 h: el tope que dibuja la barra.
const RANGE_TIMES = Array.from({ length: 24 }, (_, i) =>
  new Date(Date.UTC(2026, 6, 10, 2, 4 + i * 44)).toISOString().slice(0, 19))

// El intervalo completo, del que la barra dibuja 24.
const FULL_RANGE = Array.from({ length: 254 }, (_, i) =>
  new Date(Date.UTC(2026, 6, 10, 2, 4 + i * 4)).toISOString().slice(0, 19))

const meta: Meta<typeof TimeSheet> = {
  title: 'Patrones/Hoja del tiempo',
  component: TimeSheet,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Reproducción, hora del barrido, ventana y velocidad, la barra de tiempo y la leyenda. Siempre visible: no es una hoja que se abra y se cierre, así que no es un `<dialog>`. La pista no lleva marcas (D62): los extremos rotulados y una burbuja que sigue al tirador mientras se arrastra o se reproduce.',
      },
    },
  },
  args: {
    times: TIMES,
    current: TIMES.at(-1),
    gaps: [],
    canPrev: true,
    canNext: false,
    clock: 'utc',
    playing: false,
    palette: n0b.palette,
    withWords: true,
  },
}
export default meta
type Story = StoryObj<typeof TimeSheet>

export const EnVivo: Story = {}

export const Reproduciendo: Story = {
  args: { current: TIMES[4], playing: true, canNext: true },
}

export const ConHueco: Story = {
  name: 'Con un hueco de ingesta',
  args: {
    current: TIMES[2],
    canNext: true,
    gaps: [{ after: TIMES[2]!, before: TIMES[3]!, ms: 600_000 }],
  },
}

export const SinPaleta: Story = {
  name: 'Producto sin paleta en el catálogo',
  args: { palette: null, withWords: false },
}

export const IntervaloResumen: Story = {
  name: 'Intervalo del archivo, en Resumen',
  args: {
    times: RANGE_TIMES,
    current: RANGE_TIMES[0],
    canPrev: false,
    canNext: true,
    range: { from: RANGE_TIMES[0]!, to: RANGE_TIMES.at(-1)! },
    rangeTimes: FULL_RANGE,
    thinned: true,
  },
}

export const IntervaloCorto: Story = {
  name: 'Intervalo que cabe entero',
  args: {
    current: TIMES[0],
    canPrev: false,
    canNext: true,
    range: { from: TIMES[0]!, to: TIMES.at(-1)! },
    rangeTimes: TIMES,
  },
}
