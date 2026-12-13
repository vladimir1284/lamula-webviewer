import type { Meta, StoryObj } from '@storybook-vue/nuxt'

const meta: Meta = {
  title: 'Fundamentos/Forma',
  parameters: { layout: 'padded', docs: { description: { component: 'Radios, sombras y tamaño mínimo táctil. Todo control táctil mide al menos 44×44 px (`min-h-lm-touch min-w-lm-touch`).' } } },
}
export default meta

export const RadiosYSombras: StoryObj = {
  render: () => ({
    setup: () => ({
      radii: [['lm-sm', '8 px · chips internos'], ['lm-md', '12 px · campos, tarjetas'], ['lm-lg', '14 px · botones de acción'], ['lm-xl', '16 px · botones flotantes'], ['lm-panel', '18 px · paneles de escritorio'], ['lm-sheet', '22 px · hojas móviles (solo esquinas superiores)']],
    }),
    template: `
      <div class="flex flex-col gap-8 font-sans text-lm-text">
        <div class="flex flex-wrap gap-4">
          <div v-for="r in radii" :key="r[0]" class="flex w-40 flex-col gap-2">
            <div :class="'rounded-' + r[0]" class="h-20 border border-lm-border bg-lm-surface-muted" />
            <code class="text-lm-label">rounded-{{ r[0] }}</code>
            <span class="text-lm-caption text-lm-text-muted">{{ r[1] }}</span>
          </div>
        </div>
        <div class="flex flex-wrap gap-6 bg-lm-canvas p-6">
          <div class="flex h-24 w-48 items-center justify-center rounded-lm-xl border border-lm-border bg-lm-surface shadow-lm-float text-lm-label">shadow-lm-float</div>
          <div class="flex h-24 w-48 items-center justify-center rounded-t-lm-sheet bg-lm-surface shadow-lm-sheet text-lm-label">shadow-lm-sheet</div>
        </div>
      </div>`,
  }),
}
