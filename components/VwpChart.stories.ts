import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import VwpChart from './VwpChart.vue'
import VwpTable from './VwpTable.vue'

const LEVELS = [
  { height_ft: 1000, wind_dir_deg: 120, wind_speed_kt: 15, rms_kt: 2 },
  { height_ft: 3000, wind_dir_deg: 150, wind_speed_kt: 25, rms_kt: 3 },
  { height_ft: 6000, wind_dir_deg: 190, wind_speed_kt: 38, rms_kt: 4 },
  { height_ft: 10000, wind_dir_deg: 215, wind_speed_kt: 55, rms_kt: 9 },
  { height_ft: 18000, wind_dir_deg: 240, wind_speed_kt: 72, rms_kt: 5 },
]

const PROFILES = [
  { site_id: 'AMX', vol_time: '2026-07-11T02:58:00', levels: LEVELS },
  { site_id: 'AMX', vol_time: '2026-07-11T03:03:00', levels: LEVELS },
  { site_id: 'AMX', vol_time: '2026-07-11T03:08:18', levels: LEVELS },
] as never

const WINDOW = ['2026-07-11T02:58:00', '2026-07-11T03:03:00', '2026-07-11T03:08:18']

const meta: Meta = {
  title: 'Datos/VWP',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: 'Perfil de viento por altura y tiempo. Las barbas son WMO reimplementadas (`utils/wind/`, D25: el legado no estaba disponible). Un nivel con RMS alto se atenúa — es dato con poca confianza, no dato que falta.',
      },
    },
  },
}
export default meta

export const Grafico: StoryObj = {
  render: () => ({
    components: { VwpChart },
    setup: () => ({ PROFILES, WINDOW }),
    template: '<VwpChart :profiles="PROFILES" :window="WINDOW" joined="2026-07-11T03:08:18" units="imperial" clock="utc" />',
  }),
}

export const Tabla: StoryObj = {
  render: () => ({
    components: { VwpTable },
    setup: () => ({ PROFILES }),
    template: '<VwpTable :profiles="PROFILES" joined="2026-07-11T03:08:18" units="imperial" />',
  }),
}
