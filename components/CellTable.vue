<script setup lang="ts">
// Tabla de celdas del volumen casado, ordenada por dBZ máx desc (D22 —
// sin VIL en el feed; el GAB de NST pagina de a 6 celdas, así que dbz_max
// puede faltar: esas filas van al final con "—"). Flags: Nueva (attrs.new),
// MESO/TVS por join meso.attrs.storm_id === cell_id.
import { computed } from 'vue'
import type { Phenomenon } from '#shared/contract'
import { mesoAttrs, stormCellAttrs } from '#shared/contract'
import type { UnitsPref } from '../utils/units'
import { formatHeightKft, formatSpeedKt, heightUnit, speedUnit } from '../utils/units'
import { trackChain } from '../utils/overlay/tracks'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  /** filas completas del volumen casado (todas las kinds), o null */
  phenomena: Phenomenon[] | null
  /** null = nada dentro de tolerancia (mensaje distinto a volumen sin celdas) */
  joined: string | null
  selectedCell: string | null
  /** overrides individuales de trayectoria (checkbox por fila) */
  pastCellIds?: string[]
  futureCellIds?: string[]
  units?: UnitsPref
}>(), { units: 'imperial', pastCellIds: () => [], futureCellIds: () => [] })

const emit = defineEmits<{
  select: [cellId: string | null]
  'toggle-past-track': [cellId: string]
  'toggle-future-track': [cellId: string]
}>()

interface CellRow {
  cellId: string
  dbzMax: number | null
  heightKft: number | null
  movementDeg: number | null
  movementKt: number | null
  isNew: boolean
  hasMeso: boolean
  hasTvs: boolean
  hasPast: boolean
  hasForecast: boolean
}

const rows = computed<CellRow[]>(() => {
  if (!props.phenomena) return []
  const mesoByStorm = new Map<string, { tvs: boolean }>()
  for (const p of props.phenomena) {
    if (p.kind !== 'meso') continue
    const a = mesoAttrs(p.attrs)
    if (a.storm_id) {
      const prev = mesoByStorm.get(a.storm_id)
      mesoByStorm.set(a.storm_id, { tvs: (prev?.tvs ?? false) || a.tvs === true })
    }
  }
  return props.phenomena
    .filter(p => p.kind === 'storm_cell' && p.cell_id !== null)
    .map((p) => {
      const a = stormCellAttrs(p.attrs)
      const meso = mesoByStorm.get(p.cell_id!)
      const chain = trackChain(a)
      return {
        cellId: p.cell_id!,
        dbzMax: a.dbz_max ?? null,
        heightKft: a.dbz_max_height_kft ?? null,
        movementDeg: a.movement_deg ?? null,
        movementKt: a.movement_kt ?? null,
        isNew: a.new === true,
        hasMeso: meso !== undefined,
        hasTvs: meso?.tvs === true,
        hasPast: chain.past.length > 0,
        hasForecast: chain.forecast.length > 0,
      }
    })
    .sort((a, b) => (b.dbzMax ?? -Infinity) - (a.dbzMax ?? -Infinity))
})

function onRow(cellId: string) {
  emit('select', cellId === props.selectedCell ? null : cellId)
}

const fmt = (v: number | null, digits = 0) => (v === null ? '—' : v.toFixed(digits))
</script>

<template>
  <div class="text-sm">
    <h2 class="mb-2 font-semibold">{{ t('data.cells.title') }}</h2>
    <p
      v-if="joined === null"
      data-testid="cells-no-join"
      class="rounded-lm-sm bg-lm-surface-muted p-3 text-lm-text-muted"
    >
      {{ t('data.cells.noJoin') }}
    </p>
    <p
      v-else-if="rows.length === 0"
      data-testid="cells-empty"
      class="rounded-lm-sm bg-lm-surface-muted p-3 text-lm-text-muted"
    >
      {{ t('data.cells.empty') }}
    </p>
    <table v-else data-testid="cell-table" class="w-full border-collapse">
      <thead>
        <tr class="border-b border-lm-border text-left text-xs text-lm-text-muted">
          <th class="py-1 pr-2">ID</th>
          <th class="py-1 pr-2 text-right">{{ t('data.cells.dbzMaxHeader') }}</th>
          <th class="py-1 pr-2 text-right">{{ t('data.cells.altHeader', { unit: heightUnit(units, 'kft') }) }}</th>
          <th class="py-1 pr-2 text-right">{{ t('data.cells.movHeader') }}</th>
          <th class="py-1">Flags</th>
          <th class="py-1 pr-1 text-center" :title="t('data.cells.pastTitle')">{{ t('data.cells.pastHeader') }}</th>
          <th class="py-1 text-center" :title="t('data.cells.futureTitle')">{{ t('data.cells.futureHeader') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.cellId"
          :data-testid="`cell-row-${row.cellId}`"
          class="cursor-pointer border-b border-lm-border"
          :class="row.cellId === selectedCell ? 'bg-lm-accent-soft text-lm-accent' : 'hover:bg-lm-surface-muted'"
          @click="onRow(row.cellId)"
        >
          <td class="py-1 pr-2 font-mono">{{ row.cellId }}</td>
          <td class="py-1 pr-2 text-right font-mono">{{ fmt(row.dbzMax) }}</td>
          <td class="py-1 pr-2 text-right font-mono">{{ formatHeightKft(row.heightKft, units) }}</td>
          <td class="py-1 pr-2 text-right font-mono">
            {{ row.movementDeg === null ? '—' : `${row.movementDeg}°/${formatSpeedKt(row.movementKt, units)}${speedUnit(units)}` }}
          </td>
          <td class="py-1 text-xs">
            <span v-if="row.isNew" class="mr-1 rounded-lm-sm bg-lm-accent-soft px-1 text-lm-accent">{{ t('data.cells.newBadge') }}</span>
            <span v-if="row.hasMeso" class="mr-1 rounded-lm-sm bg-lm-late-soft px-1 text-lm-late">MESO</span>
            <span v-if="row.hasTvs" class="rounded-lm-sm bg-lm-alert-soft px-1 text-lm-alert">TVS</span>
          </td>
          <td class="py-1 pr-1 text-center">
            <input
              type="checkbox"
              :data-testid="`cell-past-${row.cellId}`"
              :aria-label="`${t('data.cells.pastTitle')} — ${row.cellId}`"
              :disabled="!row.hasPast"
              :checked="pastCellIds.includes(row.cellId)"
              @click.stop
              @change="emit('toggle-past-track', row.cellId)"
            >
          </td>
          <td class="py-1 text-center">
            <input
              type="checkbox"
              :data-testid="`cell-future-${row.cellId}`"
              :aria-label="`${t('data.cells.futureTitle')} — ${row.cellId}`"
              :disabled="!row.hasForecast"
              :checked="futureCellIds.includes(row.cellId)"
              @click.stop
              @change="emit('toggle-future-track', row.cellId)"
            >
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
