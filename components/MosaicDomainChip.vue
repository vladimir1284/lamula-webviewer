<script setup lang="ts">
// Pastilla de identidad de la vista de mosaico (D62, enmienda D43/P4 y D48).
// Hermano de `RadarProductChip.vue`: la misma pastilla, la misma fila de
// estado y la misma hoja de cambio — `RadarPickerSheet`, que ya lista
// dominios y radares, así que desde el mosaico se salta a un radar suelto y
// al revés sin aprender dos interfaces.
//
// Lo que sigue divergiendo a propósito (D48): la lista de celdas vive aquí y
// no en `DataModal`, que está acoplado a `overlayMachine`.
import { computed, ref } from 'vue'
import type { MosaicDomain, MosaicRasterMeta, Phenomenon, Product, Radar } from '#shared/contract'
import { stormCellAttrs } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import { mosaicCellId, siteColor } from '../utils/overlay/mosaic-cells'
import type { UnitsPref } from '../utils/units'
// Import explícito (no auto-import de Nuxt): así el componente también monta
// en los tests de vitest, que corren fuera del runtime de Nuxt.
import { useProductLabel } from '../composables/useProductLabel'

const props = defineProps<{
  domains: MosaicDomain[]
  domain: string
  rasterProducts: Product[]
  product: number
  productDef: RasterProductDef | null
  domainsError: { statusMessage?: string, message: string } | null
  rasterFetchError: string | null
  rasterEmpty: boolean
  raster: MosaicRasterMeta | null
  slotTimeParts: { date: string, time: string } | null
  cogError: string | null
  cursorLabel: string | null
  cursorLatLonLabel: string | null
  units: UnitsPref
  /** catálogo de radares, para la hoja de cambio compartida */
  radars?: Radar[]
  /** celdas multi-radar del slot mostrado (P5/D45) */
  cells: Phenomenon[]
  selectedCell: string | null
  /** ruta al viewer de un solo radar de un sitio del dominio (D48) */
  singleRadarPath?: string | null
}>()

const emit = defineEmits<{
  'select-product': [code: number]
  'select-cell': [cellId: string | null]
  'select-site': [site: string]
}>()

const { t } = useI18n()
const productLabel = useProductLabel()

const pickerOpen = ref(false)
const detailsOpen = ref(true)
const expanded = ref(false)
const hasError = computed(() => Boolean(props.domainsError || props.rasterFetchError || !props.productDef))

const currentDomain = computed(() => props.domains.find(d => d.domain_id === props.domain) ?? null)
const contributingIds = computed(() => new Set((props.raster?.contributing ?? []).map(c => c.site)))
/** todos los sitios del dominio en orden, marcados por si aportaron al slot */
const siteRows = computed(() =>
  (currentDomain.value?.site_ids ?? []).map(site => ({ site, contributing: contributingIds.value.has(site) })),
)

interface CellRow {
  id: string
  site: string
  cellId: string
  dbzMax: number | null
  color: string
}

const cellRows = computed<CellRow[]>(() => {
  const siteOrder = currentDomain.value?.site_ids ?? []
  return props.cells
    .filter(p => p.kind === 'storm_cell' && p.cell_id !== null)
    .map((p) => {
      const attrs = stormCellAttrs(p.attrs)
      return {
        id: mosaicCellId(p.site_id, p.cell_id!),
        site: p.site_id,
        cellId: p.cell_id!,
        dbzMax: attrs.dbz_max ?? null,
        color: siteColor(p.site_id, siteOrder),
      }
    })
    .sort((a, b) => (b.dbzMax ?? -Infinity) - (a.dbzMax ?? -Infinity))
})

function onCellRow(id: string) {
  emit('select-cell', id === props.selectedCell ? null : id)
}

const fmtDbz = (v: number | null) => (v === null ? '—' : v.toFixed(0))
</script>

<template>
  <div class="pointer-events-auto absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 flex w-[calc(100vw-5.75rem)] flex-col items-start gap-2 md:w-80 md:max-w-[calc(100vw-2rem)]">
    <button
      type="button"
      data-testid="mosaic-chip-toggle"
      class="flex h-14 w-full items-center gap-3 rounded-lm-xl border border-lm-border bg-lm-surface px-3 text-left shadow-lm-float"
      :aria-expanded="pickerOpen"
      aria-controls="radar-picker"
      @click="pickerOpen = true"
    >
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lm-md bg-lm-accent-soft text-lm-accent" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="8" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
          <rect x="13" y="13" width="8" height="8" rx="1.5" />
        </svg>
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-lm-body font-semibold text-lm-text">
          {{ currentDomain?.name ?? domain }}
        </span>
        <span class="block truncate text-lm-body-sm text-lm-text-muted">
          {{ productLabel(productDef, t('mosaic.noPaletteShort')) }}
        </span>
      </span>
      <svg class="shrink-0 text-lm-icon-subtle" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <div class="flex flex-wrap items-center gap-2">
      <LmStatusPill
        v-if="siteRows.length > 0"
        state="live"
        data-testid="mosaic-badge"
      >
        {{ t('mosaic.radarsCount', { n: siteRows.length }, siteRows.length) }}
      </LmStatusPill>
      <NuxtLink
        v-if="singleRadarPath"
        :to="singleRadarPath"
        data-testid="mosaic-exit-link"
        class="inline-flex min-h-lm-touch items-center rounded-full px-2 text-lm-body-sm font-medium text-lm-accent underline-offset-2 hover:underline"
      >
        {{ t('mosaic.singleRadarLink') }}
      </NuxtLink>
      <button
        type="button"
        data-testid="mosaic-chip-details-toggle"
        class="inline-flex h-8 items-center rounded-full border border-lm-border bg-lm-surface px-2.5 text-lm-caption text-lm-text-muted shadow-lm-float"
        :aria-expanded="detailsOpen"
        aria-controls="mosaic-chip-details"
        @click="detailsOpen = !detailsOpen; expanded = !expanded"
      >
        {{ detailsOpen ? t('chip.detailsCollapse') : t('chip.detailsExpand') }}
      </button>
    </div>

    <div
      id="mosaic-chip-details"
      class="w-full space-y-2"
      :class="[(expanded || hasError) ? 'block' : 'hidden', (detailsOpen || hasError) ? 'md:block' : 'md:hidden']"
    >
      <p
        v-if="domainsError"
        data-testid="mosaic-domains-error"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('mosaic.domainsUnavailable', { detail: domainsError.statusMessage ?? domainsError.message }) }}
      </p>
      <p
        v-if="!productDef"
        data-testid="mosaic-product-no-palette"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('mosaic.noPaletteCatalog') }}
      </p>
      <p
        v-if="rasterFetchError"
        data-testid="mosaic-raster-error"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('mosaic.fetchError', { detail: rasterFetchError }) }}
      </p>
      <p
        v-else-if="rasterEmpty"
        data-testid="mosaic-raster-empty"
        role="status"
        class="rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm text-lm-text-muted shadow-lm-float"
      >
        {{ t('mosaic.empty') }}
      </p>
      <dl
        v-else-if="raster"
        data-testid="mosaic-raster-meta"
        class="space-y-1 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm shadow-lm-float"
      >
        <div v-if="slotTimeParts" class="flex flex-col">
          <dd data-testid="mosaic-slot-time" class="font-mono text-lm-body font-semibold leading-tight text-lm-text">
            {{ slotTimeParts.time }}
          </dd>
          <dd data-testid="mosaic-slot-date" class="font-mono text-lm-caption text-lm-text-muted">
            {{ slotTimeParts.date }}
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-lm-text-muted">{{ t('mosaic.cursorValueLabel') }}</dt>
          <dd data-testid="mosaic-cursor-value" class="font-mono">{{ cursorLabel ?? '—' }}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-lm-text-muted">{{ t('mosaic.latLonLabel') }}</dt>
          <dd data-testid="mosaic-cursor-latlon" class="font-mono">{{ cursorLatLonLabel ?? '—' }}</dd>
        </div>
        <!-- cobertura en una línea: mismo dato que la máscara del mapa —
             quien aportó al slot en el color de acento, el ausente atenuado -->
        <div class="flex justify-between gap-4">
          <dt class="text-lm-text-muted">{{ t('mosaic.sitesLabel') }}</dt>
          <dd data-testid="mosaic-contributing" class="flex flex-wrap justify-end gap-x-1.5 font-mono">
            <span
              v-for="row in siteRows"
              :key="row.site"
              :data-contributing="row.contributing ? '1' : '0'"
              :class="row.contributing ? 'font-semibold text-lm-accent' : 'text-lm-text-muted'"
            >{{ row.site }}</span>
            <span v-if="siteRows.length === 0">—</span>
          </dd>
        </div>
      </dl>

      <!-- celdas multi-radar (P5/D45): mismo dato que los markers del mapa,
           coloreadas por sitio de origen; sin deduplicar entre radares -->
      <div
        v-if="cellRows.length > 0"
        data-testid="mosaic-cell-list"
        class="rounded-lm-md border border-lm-border bg-lm-surface p-2 text-lm-body-sm shadow-lm-float"
      >
        <h3 class="mb-1 font-semibold text-lm-text">{{ t('mosaic.cellsHeading') }}</h3>
        <ul class="max-h-40 space-y-0.5 overflow-y-auto">
          <li
            v-for="row in cellRows"
            :key="row.id"
            :data-testid="`mosaic-cell-row-${row.id}`"
            class="flex min-h-lm-touch cursor-pointer items-center gap-1.5 rounded-lm-sm px-1 md:min-h-0 md:py-0.5"
            :class="row.id === selectedCell ? 'bg-lm-accent-soft text-lm-accent' : 'hover:bg-lm-surface-muted'"
            @click="onCellRow(row.id)"
          >
            <span class="h-2 w-2 shrink-0 rounded-full" :style="{ backgroundColor: row.color }" />
            <span class="font-mono text-lm-text-muted">{{ row.site }}</span>
            <span class="font-mono font-semibold">{{ row.cellId }}</span>
            <span class="ml-auto font-mono text-lm-text-muted">{{ fmtDbz(row.dbzMax) }} dBZ</span>
          </li>
        </ul>
      </div>

      <p
        v-if="cogError"
        data-testid="mosaic-cog-error"
        role="alert"
        class="flex items-start gap-2 rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        <span aria-hidden="true">⚠️</span>
        <span class="min-w-0 break-words">{{ cogError }}</span>
      </p>
    </div>

    <RadarPickerSheet
      :open="pickerOpen"
      :radars="radars ?? []"
      site=""
      :raster-products="rasterProducts"
      :product="product"
      :domains="domains"
      :current-domain="domain"
      @close="pickerOpen = false"
      @select-site="emit('select-site', $event)"
      @select-product="emit('select-product', $event)"
    />
  </div>
</template>
