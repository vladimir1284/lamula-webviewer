import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import AppLogo from '../../components/AppLogo.vue'
import AppLockup from '../../components/AppLockup.vue'

const meta: Meta<typeof AppLogo> = {
  title: 'Marca/Logo',
  component: AppLogo,
  tags: ['autodocs'],
  argTypes: {
    tone: { control: 'inline-radio', options: ['brand', 'mono'] },
    size: { control: { type: 'number', min: 12, max: 256 } },
  },
  args: { size: 96, tone: 'brand', label: 'LAMULA' },
  parameters: {
    docs: { story: { height: '180px' }, description: { component: 'Herradura de 290° —la mula de la Loma de la Mula, Camagüey, donde el radar MRL-5M se instaló en 1988— con nube y lluvia: lo que el radar ve. Los clavos son recortes reales. `tone="brand"` sigue el tema; `tone="mono"` usa `currentColor`.' } },
  },
}
export default meta
type Story = StoryObj<typeof AppLogo>

export const Simbolo: Story = {}

export const Monocromo: Story = {
  args: { tone: 'mono' },
  render: args => ({ components: { AppLogo }, setup: () => ({ args }), template: '<span class="text-lm-accent"><AppLogo v-bind="args" /></span>' }),
}

export const Tamanos: Story = {
  render: () => ({
    components: { AppLogo },
    template: '<div class="flex items-end gap-6"><AppLogo v-for="s in [16, 24, 32, 48, 96]" :key="s" :size="s" /></div>',
  }),
}

export const Logotipo: Story = {
  render: () => ({ components: { AppLockup }, template: '<AppLockup :height="64" />' }),
}

export const IconoDeApp: Story = {
  render: () => ({
    template: '<div class="flex items-end gap-4"><img src="brand/app-icon.svg" width="120" height="120" alt="Icono de app LAMULA" /><img src="brand/app-icon.svg" width="60" height="60" alt="" /></div>',
  }),
}
