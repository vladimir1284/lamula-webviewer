import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import { COLOR_TOKENS } from './tokens'

const GROUPS: Record<string, string[]> = {
  'Superficies y texto': ['canvas', 'surface', 'surface-muted', 'border', 'text', 'text-muted', 'icon-subtle'],
  'Acciones': ['primary', 'on-primary', 'accent', 'accent-soft', 'on-accent', 'inverse', 'on-inverse'],
  'Estado de los datos': ['live', 'live-soft', 'live-dot', 'late', 'late-soft', 'late-border', 'late-dot', 'alert', 'alert-soft', 'alert-dot'],
}

const meta: Meta = {
  title: 'Fundamentos/Colores',
  parameters: {
    layout: 'padded',
    docs: { description: { component: 'Tokens semánticos «Tinta y cielo». Cambia el tema en la barra superior: los valores se intercambian solos (clase `.dark`). Utilidad Tailwind: `bg-lm-<nombre>`, `text-lm-<nombre>`, `border-lm-<nombre>`.' } },
  },
}
export default meta

export const Paleta: StoryObj = {
  render: () => ({
    setup: () => ({
      groups: Object.entries(GROUPS).map(([title, names]) => ({
        title,
        tokens: names.map(n => COLOR_TOKENS.find(t => t.name === n)!),
      })),
    }),
    template: `
      <div class="flex max-w-5xl flex-col gap-8 font-sans text-lm-text">
        <section v-for="g in groups" :key="g.title" class="flex flex-col gap-3">
          <h2 class="text-lm-caption uppercase tracking-wider text-lm-text-muted">{{ g.title }}</h2>
          <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <div v-for="t in g.tokens" :key="t.name" class="overflow-hidden rounded-lm-md border border-lm-border bg-lm-surface">
              <div class="h-14" :style="{ background: 'rgb(var(--lm-' + t.name + '))' }" />
              <div class="flex flex-col gap-0.5 p-3">
                <code class="text-lm-label">lm-{{ t.name }}</code>
                <span class="text-lm-caption text-lm-text-muted">{{ t.light }} · {{ t.dark }}</span>
                <span class="text-lm-caption text-lm-text-muted">{{ t.description }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>`,
  }),
}
