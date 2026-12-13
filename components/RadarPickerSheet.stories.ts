import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import RadarPickerSheet from './RadarPickerSheet.vue'

/** Catálogo de muestra: dos radares al día y uno retrasado, que es el caso
 *  que esta hoja existe para dejar ver de un vistazo. */
const now = Date.now()
const minus = (min: number) => new Date(now - min * 60_000).toISOString().slice(0, 19)

const RADARS = [
  { site_id: 'AMX', icao: 'KAMX', lat: 25.61, lon: -80.41, height_m: 4, proj4: '+proj=aeqd', first_seen_at: minus(9000), last_seen_at: minus(2) },
  { site_id: 'BYX', icao: 'KBYX', lat: 24.6, lon: -81.7, height_m: 2, proj4: '+proj=aeqd', first_seen_at: minus(9000), last_seen_at: minus(7) },
  { site_id: 'HDC', icao: 'KHDC', lat: 30.52, lon: -90.41, height_m: 12, proj4: '+proj=aeqd', first_seen_at: minus(9000), last_seen_at: minus(620) },
] as never

const PRODUCTS = [
  { code: 153, mnemonic: 'N0B', unit: 'dBZ', kind: 'raster' },
  { code: 154, mnemonic: 'N0G', unit: 'kt', kind: 'raster' },
  { code: 134, mnemonic: 'DVL', unit: 'kg/m2', kind: 'raster' },
] as never

const DOMAINS = [
  { domain_id: 'GULF', name: 'Golfo', proj4: '+proj=aeqd', width: 1052, height: 1034, cell_m: 1000, radius_m: 230_000, site_ids: ['AMX', 'BYX'] },
] as never

const meta: Meta<typeof RadarPickerSheet> = {
  title: 'Patrones/Cambiar radar',
  component: RadarPickerSheet,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Sustituye a los dos `<select>` que vivían detrás del chip. Cada radar lleva su estado de frescura calculado de `last_seen_at`, con el mismo umbral de 30 minutos que la insignia: así se ve cuál está publicando antes de abrirlo. Los nombres de ciudad no existen en el contrato (pendiente desde D59), así que se busca y se muestra por código.',
      },
    },
  },
  args: {
    open: true,
    radars: RADARS,
    site: 'AMX',
    rasterProducts: PRODUCTS,
    product: 153,
    domains: DOMAINS,
    recent: ['AMX', 'BYX'],
  },
}
export default meta
type Story = StoryObj<typeof RadarPickerSheet>

export const Abierta: Story = {
  render: args => ({
    components: { RadarPickerSheet },
    setup: () => ({ args }),
    template: '<div class="h-[720px] w-full bg-lm-canvas"><RadarPickerSheet v-bind="args" /></div>',
  }),
}

export const SinRecientes: Story = {
  name: 'Primera visita (sin recientes)',
  args: { recent: [] },
  render: args => ({
    components: { RadarPickerSheet },
    setup: () => ({ args }),
    template: '<div class="h-[720px] w-full bg-lm-canvas"><RadarPickerSheet v-bind="args" /></div>',
  }),
}
