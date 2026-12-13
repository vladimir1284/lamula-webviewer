import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import MoreSheet from './MoreSheet.vue'

const meta: Meta<typeof MoreSheet> = {
  title: 'Patrones/Menú Más (móvil)',
  component: MoreSheet,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Lo que en escritorio vive en la barra superior derecha. Los testids llevan sufijo `-mobile` a propósito: los mismos controles existen en `MapToolbar`, y dos nodos con el mismo `data-testid` rompen el modo estricto de Playwright aunque uno esté oculto.',
      },
    },
  },
  args: { open: true },
  render: args => ({
    components: { MoreSheet },
    setup: () => ({ args }),
    template: '<div class="relative h-[640px] w-full bg-lm-canvas"><MoreSheet v-bind="args" /></div>',
  }),
}
export default meta
type Story = StoryObj<typeof MoreSheet>

export const Abierto: Story = {}

export const EnElMosaico: Story = {
  name: 'En el mosaico (sin anotar)',
  args: { showAnnotations: false },
}
