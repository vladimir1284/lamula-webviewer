import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LmStatusPill from './LmStatusPill.vue'

const meta: Meta<typeof LmStatusPill> = {
  title: 'Componentes/LmStatusPill',
  component: LmStatusPill,
  parameters: {
    docs: {
      description: {
        component: 'Estado del dato. Punto de color **más texto**, siempre: el color por sí solo no dice nada a quien no lo distingue. `data-state` lleva el nombre del estado, y es lo que afirman los tests — nunca la clase de color.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof LmStatusPill>

export const Estados: Story = {
  render: () => ({
    components: { LmStatusPill },
    template: `<div class="flex flex-col items-start gap-3">
      <LmStatusPill state="live"><span class="font-semibold">En vivo</span><span class="text-lm-text-muted">· hace 2 min</span></LmStatusPill>
      <LmStatusPill state="late">Datos retrasados · hace 10 h</LmStatusPill>
      <LmStatusPill state="alert">Sin datos</LmStatusPill>
      <LmStatusPill state="archive">Archivo</LmStatusPill>
    </div>`,
  }),
}
