import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LmSegmented from './LmSegmented.vue'

const meta: Meta<typeof LmSegmented> = {
  title: 'Componentes/LmSegmented',
  component: LmSegmented,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: 'Elección entre dos o tres alternativas excluyentes. Es un `role="radiogroup"` de verdad, no una fila de botones con `aria-pressed`: el lector de pantalla anuncia «2 de 3» y las flechas recorren el grupo. Las flechas se consumen aquí (`stopPropagation`) porque la página las usa para saltar de volumen — la tecla es de quien tiene el foco (D54).',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof LmSegmented>

export const Tema: Story = {
  render: () => ({
    components: { LmSegmented },
    setup() {
      const value = ref('system')
      const options = [
        { value: 'system', label: 'Automático' },
        { value: 'light', label: 'Claro' },
        { value: 'dark', label: 'Oscuro' },
      ]
      return { value, options }
    },
    template: '<LmSegmented v-model="value" label="Tema" :options="options" />',
  }),
}

export const DosOpciones: Story = {
  render: () => ({
    components: { LmSegmented },
    setup() {
      const value = ref('local')
      const options = [
        { value: 'local', label: 'Local' },
        { value: 'utc', label: 'UTC' },
      ]
      return { value, options }
    },
    template: '<LmSegmented v-model="value" label="Hora" :options="options" />',
  }),
}
