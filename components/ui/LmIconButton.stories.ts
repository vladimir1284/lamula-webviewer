import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LmIconButton from './LmIconButton.vue'

const ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>'

const meta: Meta<typeof LmIconButton> = {
  title: 'Componentes/LmIconButton',
  component: LmIconButton,
  args: { label: 'Capas' },
  parameters: {
    docs: {
      description: {
        component: 'Botón de solo icono. `float` (44 px, redondo) es el que vive sobre el mapa, donde el puntero es el dedo; `bar` (40 px) el de las barras de escritorio; `sheet` (44 px, cuadrado) el ✕ de las hojas. `label` es obligatorio: sin texto visible, es el único nombre accesible que tiene.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof LmIconButton>

export const Tamanos: Story = {
  render: args => ({
    components: { LmIconButton },
    setup: () => ({ args }),
    template: `<div class="flex items-center gap-4">
      <LmIconButton v-bind="args" size="float">${ICON}</LmIconButton>
      <LmIconButton v-bind="args" size="sheet">${ICON}</LmIconButton>
      <LmIconButton v-bind="args" size="bar">${ICON}</LmIconButton>
    </div>`,
  }),
}

export const Estados: Story = {
  render: args => ({
    components: { LmIconButton },
    setup: () => ({ args }),
    template: `<div class="flex items-center gap-4">
      <LmIconButton v-bind="args">${ICON}</LmIconButton>
      <LmIconButton v-bind="args" :pressed="true">${ICON}</LmIconButton>
      <LmIconButton v-bind="args" :disabled="true">${ICON}</LmIconButton>
    </div>`,
  }),
}
