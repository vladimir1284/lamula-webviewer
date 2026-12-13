import type { Meta, StoryObj } from '@storybook-vue/nuxt'
import CellTable from './CellTable.vue'

/** Fenómenos de muestra: una celda con meso, otra con TVS, otra nueva. */
const PHENOMENA = [
  {
    site_id: 'AMX', vol_time: '2026-07-11T03:08:18', kind: 'storm_cell', cell_id: 'K4',
    lat: 25.9, lon: -80.1, x_km: 30, y_km: 32,
    attrs: { dbz_max: 58, dbz_max_height_kft: 18.2, movement_deg: 240, movement_kt: 22, is_new: false },
  },
  {
    site_id: 'AMX', vol_time: '2026-07-11T03:08:18', kind: 'storm_cell', cell_id: 'B1',
    lat: 25.4, lon: -80.6, x_km: -20, y_km: -22,
    attrs: { dbz_max: 44, dbz_max_height_kft: 12.0, movement_deg: 255, movement_kt: 18, is_new: true },
  },
  {
    site_id: 'AMX', vol_time: '2026-07-11T03:08:18', kind: 'meso', cell_id: 'M7',
    lat: 25.9, lon: -80.1, x_km: 30, y_km: 32,
    attrs: { storm_id: 'K4', tvs: true },
  },
] as never

const meta: Meta<typeof CellTable> = {
  title: 'Datos/Tabla de celdas',
  component: CellTable,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: 'Celdas de tormenta del volumen, ordenadas por dBZ máximo. `dbz_max` puede faltar (el GAB del NST pagina de a 6, D22), y entonces la fila muestra «—» en vez de inventar un cero.',
      },
    },
  },
  args: {
    phenomena: PHENOMENA,
    joined: '2026-07-11T03:08:18',
    selectedCell: null,
    pastCellIds: [],
    futureCellIds: [],
    units: 'imperial',
  },
}
export default meta
type Story = StoryObj<typeof CellTable>

export const ConCeldas: Story = {}

export const ConUnaSeleccionada: Story = {
  args: { selectedCell: 'K4' },
}

export const SinCeldas: Story = {
  args: { phenomena: [] as never },
}

export const SinJoinTemporal: Story = {
  name: 'Fuera de tolerancia de join (D24)',
  args: { joined: null },
}
