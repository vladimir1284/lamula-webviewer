import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import NearbyNotice from './NearbyNotice.vue'

const meta: Meta<typeof NearbyNotice> = {
  title: 'Patrones/Aviso de cercanía',
  component: NearbyNotice,
  args: { siteId: 'AMX' },
  parameters: {
    docs: {
      description: {
        component: 'Aparece unos segundos cuando el radar lo eligió la cercanía al visitante (cabeceras de geolocalización de Cloudflare, sin pedir permiso). `role="status"`: es información, no un problema, así que un lector de pantalla lo anuncia sin interrumpir.',
      },
    },
  },
}
export default meta

export const Aviso: StoryObj<typeof NearbyNotice> = {}
