import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import LmSheet from './LmSheet.vue'

const meta: Meta<typeof LmSheet> = {
  title: 'Componentes/LmSheet',
  component: LmSheet,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Hoja inferior en móvil, panel lateral en `md:`. Es un `<dialog>` nativo: **modal** (`showModal()`) debajo de `md`, donde la trampa de foco, el velo y Escape son justo lo que se quiere, y **no modal** (`show()`) en `md:`, donde el panel no debe bloquear el mapa. Se cierra con ✕, Escape, clic en el velo o arrastrando el asa hacia abajo. Para verla en las dos formas, estrecha la ventana del canvas.',
      },
    },
  },
}
export default meta
type Story = StoryObj<typeof LmSheet>

export const MediaAltura: Story = {
  render: () => ({
    components: { LmSheet },
    setup() {
      const open = ref(true)
      return { open }
    },
    template: `<div class="relative h-[640px] w-full bg-lm-canvas">
      <button type="button" class="m-4 rounded-lm-lg border border-lm-border bg-lm-surface px-4 py-2 text-lm-body" @click="open = true">Abrir</button>
      <LmSheet :open="open" title="Capas" close-label="Cerrar" height="half" @close="open = false">
        <p class="text-lm-body-sm text-lm-text-muted">A media altura el mapa sigue a la vista: es la hoja de capas, donde el usuario quiere ver el efecto de lo que enciende.</p>
      </LmSheet>
    </div>`,
  }),
}

export const CasiCompleta: Story = {
  render: () => ({
    components: { LmSheet },
    setup() {
      const open = ref(true)
      return { open }
    },
    template: `<div class="relative h-[640px] w-full bg-lm-canvas">
      <button type="button" class="m-4 rounded-lm-lg border border-lm-border bg-lm-surface px-4 py-2 text-lm-body" @click="open = true">Abrir</button>
      <LmSheet :open="open" title="Cambiar radar" close-label="Cerrar" height="full" @close="open = false">
        <p class="text-lm-body-sm text-lm-text-muted">Casi a pantalla completa: la hoja de cambiar radar necesita sitio para el buscador y la lista.</p>
      </LmSheet>
    </div>`,
  }),
}
