import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LmChip from './LmChip.vue'
import LmToggleChip from './LmToggleChip.vue'

const meta: Meta = {
  title: 'Componentes/LmChip',
  parameters: {
    docs: {
      description: {
        component: '`LmChip` es una pastilla de lectura o de acción; sin `interactive` se renderiza como `<span>`, porque un `<button>` que no hace nada es una parada de más al tabular. `LmToggleChip` es la versión con estado (`aria-pressed`): encendida cambia fondo, borde y texto a la vez, para que el estado no dependa solo del color.',
      },
    },
  },
}
export default meta

export const Lectura: StoryObj = {
  render: () => ({
    components: { LmChip },
    template: `<div class="flex items-center gap-2">
      <LmChip>50 min</LmChip>
      <LmChip>1×</LmChip>
      <LmChip size="sm">VCP 215</LmChip>
      <LmChip :interactive="true">Cambiar día</LmChip>
    </div>`,
  }),
}

export const Conmutables: StoryObj = {
  render: () => ({
    components: { LmToggleChip },
    setup() {
      const on = ref<string[]>(['Costa', 'Anillos de rango'])
      const items = ['Costa', 'Anillos de rango', 'Fronteras', 'Ríos', 'Radiales', 'Retícula']
      const toggle = (name: string) => {
        on.value = on.value.includes(name) ? on.value.filter(n => n !== name) : [...on.value, name]
      }
      return { on, items, toggle }
    },
    template: `<div class="flex max-w-sm flex-wrap gap-2">
      <LmToggleChip v-for="i in items" :key="i" :pressed="on.includes(i)" @toggle="toggle(i)">{{ i }}</LmToggleChip>
    </div>`,
  }),
}
