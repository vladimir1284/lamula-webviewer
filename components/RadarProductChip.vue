<script setup lang="ts">
// Pastilla de identidad arriba a la izquierda (D62, enmienda D36/D56).
//
// Qué se está mirando y en qué estado está el dato, siempre visible. Lo que
// cambió con el rediseño: los dos `<select>` que vivían detrás del chip se
// fueron a una hoja propia (`RadarPickerSheet`) — un desplegable nativo con
// una docena de códigos de cuatro letras no se busca en un móvil— y la
// leyenda bajó a la hoja del tiempo, que es donde se mira.
//
// El bloque de estado del raster (hora del volumen, VCP, elevación, valor
// bajo el cursor) sigue aquí tras un botón de detalle: en F3 se muda al panel
// izquierdo de escritorio y a la tarjeta de «tocar el mapa» en móvil.
import { computed, ref } from 'vue'
import type { MosaicDomain, Radar, Product, RasterMeta } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import type { UnitsPref } from '../utils/units'
// Import explícito (no auto-import de Nuxt): así el componente también monta
// en los tests de vitest, que corren fuera del runtime de Nuxt.
import { useProductLabel } from '../composables/useProductLabel'

const props = defineProps<{
  radars: Radar[]
  site: string
  rasterProducts: Product[]
  product: number
  productDef: RasterProductDef | null
  radar: Radar | null
  radarsError: { statusMessage?: string, message: string } | null
  rasterFetchError: string | null
  rasterEmpty: boolean
  raster: RasterMeta | null
  volTimeParts: { date: string, time: string } | null
  cogError: string | null
  cursorLabel: string | null
  cursorLatLonLabel: string | null
  units: UnitsPref
  /** dominios de mosaico para la hoja de cambio; vacío si no están disponibles */
  domains?: MosaicDomain[]
  /** radares abiertos recientemente, el más reciente primero */
  recent?: string[]
  /** ruta al mosaico que incluye este sitio (D43/P4); null = no pertenece a ninguno */
  mosaicPath?: string | null
}>()

const emit = defineEmits<{
  'select-site': [site: string]
  'select-product': [code: number]
}>()

const { t } = useI18n()
const productLabel = useProductLabel()

const pickerOpen = ref(false)
// El detalle nace abierto en escritorio y cerrado en móvil, donde el mapa
// manda; un error lo abre en los dos casos sin esperar a que nadie toque.
const detailsOpen = ref(true)
const expanded = ref(false)
const vcpInfoModal = ref<{ open: () => void }>()
const hasError = computed(() => Boolean(props.radarsError || props.rasterFetchError || !props.productDef))

const productName = computed(() => productLabel(props.productDef, String(props.product)))

// El aviso de cercanía ofrece «Cambiar»: abre esta misma hoja, para que no
// haya dos caminos distintos a la misma pantalla.
defineExpose({ openPicker: () => { pickerOpen.value = true } })
</script>

<template>
  <div class="pointer-events-auto absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 flex w-[calc(100vw-5.75rem)] flex-col items-start gap-2 md:w-80 md:max-w-[calc(100vw-2rem)]">
    <!-- Pastilla: icono, qué radar y qué producto, y el chevron que abre la
         hoja de cambio. 56 px de alto, el objetivo táctil del rediseño. -->
    <button
      type="button"
      data-testid="radar-chip-toggle"
      class="flex h-14 w-full items-center gap-3 rounded-lm-xl border border-lm-border bg-lm-surface px-3 text-left shadow-lm-float"
      :aria-expanded="pickerOpen"
      aria-controls="radar-picker"
      @click="pickerOpen = true"
    >
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lm-md bg-lm-accent-soft text-lm-accent" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="12" r="2.5" />
          <path d="M12 5.5a6.5 6.5 0 0 1 6.5 6.5" />
          <path d="M12 2a10 10 0 0 1 10 10" />
        </svg>
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-lm-body font-semibold text-lm-text">{{ site }}</span>
        <span class="block truncate text-lm-body-sm text-lm-text-muted">{{ productName }}</span>
      </span>
      <svg class="shrink-0 text-lm-icon-subtle" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <!-- Fila de estado: frescura, acceso al mosaico y el botón de detalle.
         Fuera del <button> de arriba: un <a> dentro de un <button> es HTML
         inválido, y de paso el nombre accesible del botón queda limpio (D56). -->
    <div class="flex flex-wrap items-center gap-2">
      <FreshnessBadge v-if="radar" :last-seen-at="radar.last_seen_at" class="ml-0" />
      <NuxtLink
        v-if="mosaicPath"
        data-testid="mosaic-enter-link"
        :to="mosaicPath"
        class="inline-flex min-h-lm-touch items-center rounded-full px-2 text-lm-body-sm font-medium text-lm-accent underline-offset-2 hover:underline"
      >
        {{ t('chip.mosaicLink') }}
      </NuxtLink>
      <button
        type="button"
        data-testid="radar-chip-details-toggle"
        class="inline-flex h-8 items-center rounded-full border border-lm-border bg-lm-surface px-2.5 text-lm-caption text-lm-text-muted shadow-lm-float"
        :aria-expanded="detailsOpen"
        aria-controls="radar-chip-details"
        @click="detailsOpen = !detailsOpen; expanded = !expanded"
      >
        {{ detailsOpen ? t('chip.detailsCollapse') : t('chip.detailsExpand') }}
      </button>
    </div>

    <div
      id="radar-chip-details"
      class="w-full space-y-2"
      :class="[(expanded || hasError) ? 'block' : 'hidden', (detailsOpen || hasError) ? 'md:block' : 'md:hidden']"
    >
      <p
        v-if="radarsError"
        data-testid="radars-error"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('chip.radarsUnavailable', { detail: radarsError.statusMessage ?? radarsError.message }) }}
      </p>
      <p
        v-if="!productDef"
        data-testid="product-no-palette"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('chip.noPaletteCatalog') }}
      </p>
      <p
        v-if="rasterFetchError"
        data-testid="raster-error"
        role="alert"
        class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        {{ t('chip.rasterFetchError', { detail: rasterFetchError }) }}
      </p>
      <p
        v-else-if="rasterEmpty"
        data-testid="raster-empty"
        role="status"
        class="rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm text-lm-text-muted shadow-lm-float"
      >
        {{ t('chip.rasterEmpty') }}
      </p>
      <dl
        v-else-if="raster"
        data-testid="raster-meta"
        class="space-y-1 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm shadow-lm-float"
      >
        <div v-if="volTimeParts || raster.vcp != null || raster.el_angle != null" class="flex justify-between gap-4">
          <div v-if="volTimeParts" class="flex flex-col">
            <dd data-testid="raster-vol-time" class="font-mono text-lm-body font-semibold leading-tight text-lm-text">
              {{ volTimeParts.time }}
            </dd>
            <dd data-testid="raster-vol-date" class="font-mono text-lm-caption text-lm-text-muted">
              {{ volTimeParts.date }}
            </dd>
          </div>
          <div v-if="raster.vcp != null || raster.el_angle != null" class="flex flex-col items-start gap-0.5">
            <div v-if="raster.vcp != null" class="flex items-center gap-4">
              <dt class="text-lm-text-muted">VCP</dt>
              <span class="flex items-center gap-1">
                <dd class="font-mono">{{ raster.vcp }}</dd>
                <button
                  type="button"
                  data-testid="vcp-help-button"
                  :aria-label="t('chip.vcpHelpAriaLabel')"
                  class="grid h-4 w-4 shrink-0 -translate-y-px place-items-center rounded-full bg-lm-accent text-[10px] font-bold leading-none text-lm-on-accent hover:brightness-110"
                  @click="vcpInfoModal?.open()"
                >
                  ?
                </button>
              </span>
            </div>
            <div v-if="raster.el_angle != null" class="flex gap-2">
              <dt class="text-lm-text-muted">{{ t('chip.elevLabel') }}</dt>
              <dd class="font-mono">{{ raster.el_angle }}°</dd>
            </div>
          </div>
        </div>
        <div class="flex justify-between">
          <dt class="text-lm-text-muted">{{ t('chip.cursorValueLabel') }}</dt>
          <dd data-testid="cursor-value" class="font-mono">{{ cursorLabel ?? '—' }}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-lm-text-muted">{{ t('chip.latLonLabel') }}</dt>
          <dd data-testid="cursor-latlon" class="font-mono">{{ cursorLatLonLabel ?? '—' }}</dd>
        </div>
      </dl>

      <!-- fallo de carga del COG: aviso aparte, no oculta la metadata -->
      <p
        v-if="cogError"
        data-testid="cog-error"
        role="alert"
        class="flex items-start gap-2 rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
      >
        <span aria-hidden="true">⚠️</span>
        <span class="min-w-0 break-words">{{ cogError }}</span>
      </p>
    </div>

    <RadarPickerSheet
      :open="pickerOpen"
      :radars="radars"
      :site="site"
      :raster-products="rasterProducts"
      :product="product"
      :domains="domains"
      :recent="recent"
      :mosaic-path="mosaicPath"
      @close="pickerOpen = false"
      @select-site="emit('select-site', $event)"
      @select-product="emit('select-product', $event)"
    />

    <VcpInfoModal ref="vcpInfoModal" :vcp="raster?.vcp ?? null" />
  </div>
</template>
