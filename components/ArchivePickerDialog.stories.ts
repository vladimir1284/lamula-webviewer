import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import { onMounted, ref } from 'vue'
import { syntheticTimes } from '../tests/helpers/archive'
import ArchivePickerDialog from './ArchivePickerDialog.vue'

const TIMES = syntheticTimes({ end: '2026-07-11T03:16:49' })

const meta: Meta<typeof ArchivePickerDialog> = {
  title: 'Patrones/Selector de intervalo',
  component: ArchivePickerDialog,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Elige «Desde» y «Hasta» sobre lo que de verdad hay en el archivo, como un viaje de ida y vuelta (D65). Una fila por día y una celda por hora, en la misma hora local o UTC que la barra de tiempo. Pantalla completa por debajo de `sm`; por debajo de `lg` se ve un día a la vez.',
      },
    },
  },
  args: { load: async () => TIMES, clock: 'utc' },
  render: args => ({
    components: { ArchivePickerDialog },
    setup() {
      const dialog = ref<InstanceType<typeof ArchivePickerDialog> | null>(null)
      onMounted(() => dialog.value?.open())
      return { args, dialog }
    },
    template: '<div style="min-height: 640px"><ArchivePickerDialog ref="dialog" v-bind="args" /></div>',
  }),
}
export default meta
type Story = StoryObj<typeof ArchivePickerDialog>

export const SinElegir: Story = {}

export const ConIntervalo: Story = {
  args: { range: { from: TIMES[300]!, to: TIMES[640]! } },
}

export const ArchivoVacio: Story = {
  name: 'Radar sin observaciones',
  args: { load: async () => [] },
}

export const Fallo: Story = {
  name: 'No se pudo cargar',
  args: { load: async () => { throw new Error('HTTP 503') } },
}
