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

const props = withDefaults(defineProps<{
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
  /** panel desplegado en escritorio; lo gobierna la página (ver D62/F5) */
  detailsOpen?: boolean
}>(), {
  radars: () => [],
  singleRadarPath: null,
  detailsOpen: true,
})

const emit = defineEmits<{
  'select-product': [code: number]
  'select-cell': [cellId: string | null]
  'select-site': [site: string]
  'update:detailsOpen': [open: boolean]
}>()

const { t } = useI18n()
const productLabel = useProductLabel()

const pickerOpen = ref(false)
const expanded = ref(false)
const hasError = computed(() => Boolean(props.domainsError || props.rasterFetchError || !props.productDef))
/** Plegado en escritorio: una línea, como la barra de botones de arriba. */
const collapsed = computed(() => props.detailsOpen === false && !hasError.value)
function toggleDetails() {
  emit('update:detailsOpen', !props.detailsOpen)
  expanded.value = !expanded.value
}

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

// El atajo `/` abre esta misma hoja, igual que en el viewer de un solo radar.
defineExpose({ openPicker: () => { pickerOpen.value = true } })
</script>

<template>
  <div
    class="pointer-events-auto absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 flex w-[calc(100vw-5.75rem)] flex-col items-start gap-2 md:left-5 md:top-5 md:max-w-[calc(100vw-2rem)] md:rounded-lm-panel md:border md:border-lm-border md:bg-lm-surface md:shadow-lm-float"
    :class="collapsed
      ? 'md:h-11 md:w-auto md:flex-row md:items-center md:gap-1 md:px-1.5 md:py-0'
      : 'md:w-[360px] md:gap-3 md:p-4'"
  >
    <!-- Misma fila de marca que el viewer de un solo radar (D48/D62). -->
    <div
      class="hidden w-full flex-wrap items-center gap-x-2 gap-y-1 md:flex"
      :class="{ 'md:!hidden': collapsed }"
    >
      <AppLogo :size="30" class="shrink-0" />
      <span class="text-[16px] text-lm-text">
        <strong class="font-brand font-bold">LAMULA</strong> WebViewer
      </span>
      <LmStatusPill v-if="siteRows.length > 0" state="live" class="shrink-0">
        {{ t('mosaic.radarsCount', { n: siteRows.length }, siteRows.length) }}
      </LmStatusPill>
    </div>
    <button
      type="button"
      data-testid="mosaic-chip-toggle"
      class="flex h-14 w-full items-center gap-3 rounded-lm-xl border border-lm-border bg-lm-surface px-3 text-left shadow-lm-float md:bg-lm-surface-muted md:shadow-none"
      :class="collapsed ? 'md:h-9 md:w-auto md:gap-2 md:border-0 md:bg-transparent md:px-1' : ''"
      :aria-expanded="pickerOpen"
      aria-controls="radar-picker"
      @click="pickerOpen = true"
    >
      <span
        class="grid h-9 w-9 shrink-0 place-items-center rounded-lm-md bg-lm-accent-soft text-lm-accent"
        :class="{ 'md:h-7 md:w-7': collapsed }"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <rect x="3" y="3" width="8" height="8" rx="1.5" />
          <rect x="13" y="3" width="8" height="8" rx="1.5" />
          <rect x="3" y="13" width="8" height="8" rx="1.5" />
          <rect x="13" y="13" width="8" height="8" rx="1.5" />
        </svg>
      </span>
      <span class="min-w-0 flex-1" :class="collapsed ? 'md:flex md:items-baseline md:gap-1.5' : ''">
        <span class="block truncate text-lm-body font-semibold text-lm-text">
          {{ currentDomain?.name ?? domain }}
        </span>
        <span class="block truncate text-lm-body-sm text-lm-text-muted">
          {{ productLabel(productDef, t('mosaic.noPaletteShort')) }}
        </span>
      </span>
      <kbd
        class="hidden h-6 w-6 shrink-0 place-items-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-caption text-lm-text-muted md:grid"
        :class="{ 'md:!hidden': collapsed }"
      >/</kbd>
      <svg class="shrink-0 text-lm-icon-subtle" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <div
      class="flex w-full flex-wrap items-center gap-2"
      :class="{ 'md:w-auto md:flex-nowrap': collapsed }"
    >
      <LmStatusPill
        v-if="siteRows.length > 0"
        state="live"
        data-testid="mosaic-badge"
        class="md:hidden"
        :class="{ 'md:!inline-flex': collapsed }"
      >
        {{ t('mosaic.radarsCount', { n: siteRows.length }, siteRows.length) }}
      </LmStatusPill>
      <NuxtLink
        v-if="singleRadarPath"
        :to="singleRadarPath"
        data-testid="mosaic-exit-link"
        class="inline-flex min-h-lm-touch items-center rounded-full border border-lm-border bg-lm-surface px-3 text-lm-body-sm font-medium text-lm-accent underline-offset-2 shadow-lm-float hover:underline md:border-0 md:bg-transparent md:px-2 md:shadow-none"
        :class="{ 'md:!hidden': collapsed }"
      >
        {{ t('mosaic.singleRadarLink') }}
      </NuxtLink>
      <button
        type="button"
        data-testid="mosaic-chip-details-toggle"
        class="inline-flex h-8 items-center rounded-full border border-lm-border bg-lm-surface px-2.5 text-lm-caption text-lm-text-muted shadow-lm-float md:ml-auto md:shadow-none"
        :class="collapsed ? 'md:h-9 md:w-9 md:justify-center md:border-0 md:px-0' : ''"
        :aria-expanded="detailsOpen"
        aria-controls="mosaic-chip-details"
        :aria-label="collapsed ? t('chip.detailsExpand') : undefined"
        @click="toggleDetails"
      >
        <span :class="{ 'md:hidden': collapsed }">
          {{ detailsOpen ? t('chip.detailsCollapse') : t('chip.detailsExpand') }}
        </span>
        <svg
          v-if="collapsed"
          class="hidden md:block"
          viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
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
        class="w-full space-y-2 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm shadow-lm-float md:rounded-none md:border-0 md:p-0 md:shadow-none"
      >
        <!-- en escritorio, una ficha más: mismo fondo que las de abajo -->
        <div class="md:rounded-lm-md md:bg-lm-surface-muted md:px-3 md:py-2">
          <p class="hidden text-lm-caption uppercase tracking-wide text-lm-text-muted md:block">
            {{ t('chip.underCursor') }}
          </p>
          <div class="flex items-baseline justify-between gap-3">
            <dt class="shrink-0 text-lm-text-muted md:hidden">{{ t('mosaic.cursorValueLabel') }}</dt>
            <dd data-testid="mosaic-cursor-value" class="font-mono md:text-lm-title">{{ cursorLabel ?? '—' }}</dd>
            <dd data-testid="mosaic-cursor-latlon" class="truncate font-mono text-lm-caption text-lm-text-muted">
              {{ cursorLatLonLabel ?? '—' }}
            </dd>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="min-w-0 rounded-lm-md bg-lm-surface-muted px-2 py-1.5">
            <dt class="truncate text-lm-caption text-lm-text-muted">{{ t('map.point.sweep') }}</dt>
            <dd data-testid="mosaic-slot-time" class="truncate font-mono text-lm-body-sm text-lm-text">
              {{ slotTimeParts?.time ?? '—' }}
            </dd>
            <dd data-testid="mosaic-slot-date" class="truncate font-mono text-lm-caption text-lm-text-muted">
              {{ slotTimeParts?.date ?? '' }}
            </dd>
          </div>
          <!-- cobertura: mismo dato que la máscara del mapa — quien aportó al
               slot en el color de acento, el ausente atenuado -->
          <div class="min-w-0 rounded-lm-md bg-lm-surface-muted px-2 py-1.5">
            <dt class="truncate text-lm-caption text-lm-text-muted">{{ t('mosaic.sitesLabel') }}</dt>
            <dd data-testid="mosaic-contributing" class="flex flex-wrap gap-x-1.5 font-mono text-lm-body-sm">
              <span
                v-for="row in siteRows"
                :key="row.site"
                :data-contributing="row.contributing ? '1' : '0'"
                :class="row.contributing ? 'font-semibold text-lm-accent' : 'text-lm-text-muted'"
              >{{ row.site }}</span>
              <span v-if="siteRows.length === 0">—</span>
            </dd>
          </div>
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
