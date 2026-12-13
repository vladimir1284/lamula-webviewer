import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import { TYPE_SCALE } from './tokens'

const meta: Meta = {
  title: 'Fundamentos/Tipografía',
  parameters: {
    layout: 'padded',
    docs: { description: { component: 'Inter (variable, autoalojada con @fontsource). Cifras siempre `tabular-nums` en horas y valores. Utilidad: `text-lm-<nombre>`; los tamaños de Tailwind de siempre (`text-xs`…) siguen existiendo para el código no migrado.' } },
  },
}
export default meta

export const Escala: StoryObj = {
  render: () => ({
    setup: () => ({ scale: TYPE_SCALE }),
    template: `
      <div class="flex max-w-3xl flex-col divide-y divide-lm-border font-sans text-lm-text">
        <div v-for="s in scale" :key="s.name" class="grid grid-cols-[140px_1fr] items-baseline gap-4 py-4">
          <div class="flex flex-col">
            <code class="text-lm-label">text-lm-{{ s.name }}</code>
            <span class="text-lm-caption text-lm-text-muted">{{ s.size }} / {{ s.lineHeight }} · {{ s.weight }}</span>
          </div>
          <div class="flex flex-col gap-1">
            <span :class="'text-lm-' + s.name" class="tabular-nums">AMX · Miami 09:39 AST — 38 dBZ</span>
            <span class="text-lm-caption text-lm-text-muted">{{ s.usage }}</span>
          </div>
        </div>
      </div>`,
  }),
}
