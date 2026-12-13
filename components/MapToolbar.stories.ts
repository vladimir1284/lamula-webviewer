import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import MapToolbar from './MapToolbar.vue'

const meta: Meta<typeof MapToolbar> = {
  title: 'Patrones/Barra de escritorio',
  component: MapToolbar,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Compartir, exportar, anotar | tema, más. Solo en `md:`: en móvil estas acciones viven tras el ⋯, porque una fila de iconos de 40 px no es tocable y el pulgar no llega a la esquina superior derecha. El botón de tema alterna entre claro y oscuro EXPLÍCITOS — lo que el usuario quiere al pulsarlo es ver lo otro ahora mismo; «Automático» sigue en preferencias.',
      },
    },
  },
  render: args => ({
    components: { MapToolbar },
    setup: () => ({ args }),
    template: '<div class="relative h-56 w-full bg-lm-canvas"><MapToolbar v-bind="args" /></div>',
  }),
}
export default meta
type Story = StoryObj<typeof MapToolbar>

export const Completa: Story = {}

export const ConOpinionSinLeer: Story = {
  name: 'Con opinión sin leer',
  args: { unreadFeedbackCount: 2 },
}

export const EnElMosaico: Story = {
  name: 'En el mosaico (sin anotar)',
  args: { showAnnotations: false },
}
