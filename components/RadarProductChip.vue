<script setup lang="ts">
// Pastilla de identidad arriba a la izquierda (D62, enmienda D36/D56).
//
// Qué se está mirando y en qué estado está el dato, siempre visible. Lo que
// cambió con el rediseño: los dos `<select>` que vivían detrás del chip se
// fueron a una hoja propia (`RadarPickerSheet`) — un desplegable nativo con
// una docena de códigos de cuatro letras no se busca en un móvil— y la
// leyenda bajó a la hoja del tiempo, que es donde se mira.
//
// En `md:` el mismo componente ES el panel izquierdo de escritorio (D62/F3):
// marca, estado, botón de radar con su atajo, y «bajo el cursor» con la
// rejilla de barrido/elevación/VCP. En móvil es la pastilla flotante y el
// detalle vive tras un botón; el dato del punto, en la tarjeta de «tocar el
// mapa». Un solo componente y un solo juego de props para las dos formas:
// duplicarlo garantizaba que se desincronizaran.
import { computed, ref } from 'vue'
import type { MosaicDomain, Radar, Product, RasterMeta } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import type { UnitsPref } from '../utils/units'
// Import explícito (no auto-import de Nuxt): así el componente también monta
// en los tests de vitest, que corren fuera del runtime de Nuxt.
import { useProductLabel } from '../composables/useProductLabel'

const props = withDefaults(defineProps<{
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
  /**
   * Panel desplegado en escritorio. Lo gobierna la PÁGINA y no este
   * componente porque «Ocultar paleta y detalles» hace lo que dice: también
   * esconde la tarjeta de leyenda, que es un hermano, no un hijo.
   */
  detailsOpen?: boolean
}>(), {
  domains: () => [],
  recent: () => [],
  mosaicPath: null,
  detailsOpen: true,
})

const emit = defineEmits<{
  'select-site': [site: string]
  'select-product': [code: number]
  'update:detailsOpen': [open: boolean]
}>()

const { t } = useI18n()
const productLabel = useProductLabel()

const pickerOpen = ref(false)
// El detalle nace abierto en escritorio y cerrado en móvil, donde el mapa
// manda; un error lo abre en los dos casos sin esperar a que nadie toque.
const expanded = ref(false)
/** Plegado en escritorio: la tarjeta se reduce a una línea, como la barra de
 *  botones de arriba a la derecha. */
const collapsed = computed(() => props.detailsOpen === false && !hasError.value)
const vcpInfoModal = ref<{ open: () => void }>()
const hasError = computed(() => Boolean(props.radarsError || props.rasterFetchError || !props.productDef))
function toggleDetails() {
  emit('update:detailsOpen', !props.detailsOpen)
  expanded.value = !expanded.value
}

const productName = computed(() => productLabel(props.productDef, String(props.product)))

// El aviso de cercanía ofrece «Cambiar»: abre esta misma hoja, para que no
// haya dos caminos distintos a la misma pantalla.
defineExpose({ openPicker: () => { pickerOpen.value = true } })
</script>

<template>
  <div
    class="pointer-events-auto absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-20 flex w-[calc(100vw-5.75rem)] flex-col items-start gap-2 md:left-5 md:top-5 md:max-w-[calc(100vw-2rem)] md:rounded-lm-panel md:border md:border-lm-border md:bg-lm-surface md:shadow-lm-float"
    :class="collapsed
      ? 'md:h-11 md:w-auto md:flex-row md:items-center md:gap-1 md:px-1.5 md:py-0'
      : 'md:w-[360px] md:gap-3 md:p-4'"
  >
    <!-- Fila de marca: solo en escritorio. En móvil la marca no cabe sin
         robarle sitio al mapa, y el favicon ya identifica la pestaña. -->
    <div
      class="hidden w-full flex-wrap items-center gap-x-2 gap-y-1 md:flex"
      :class="{ 'md:!hidden': collapsed }"
    >
      <AppLogo :size="30" class="shrink-0" />
      <span class="text-[16px] text-lm-text">
        <strong class="font-brand font-bold">LAMULA</strong> WebViewer
      </span>
      <FreshnessBadge v-if="radar" :last-seen-at="radar.last_seen_at" testid="freshness-badge-desktop" compact class="shrink-0" />
    </div>
    <!-- Pastilla: icono, qué radar y qué producto, y el chevron que abre la
         hoja de cambio. 56 px de alto, el objetivo táctil del rediseño. -->
    <button
      type="button"
      data-testid="radar-chip-toggle"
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
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="12" r="2.5" />
          <path d="M12 5.5a6.5 6.5 0 0 1 6.5 6.5" />
          <path d="M12 2a10 10 0 0 1 10 10" />
        </svg>
      </span>
      <!-- Plegada, sitio y producto van en la MISMA línea; desplegada, uno
           sobre otro como en móvil. -->
      <span class="min-w-0 flex-1" :class="collapsed ? 'md:flex md:items-baseline md:gap-1.5' : ''">
        <span class="block truncate text-lm-body font-semibold text-lm-text">{{ site }}</span>
        <span class="block truncate text-lm-body-sm text-lm-text-muted">{{ productName }}</span>
      </span>
      <!-- Tecla dibujada: el atajo existe de verdad (ver la página), así que
           se enseña donde hay teclado. -->
      <kbd
        class="hidden h-6 w-6 shrink-0 place-items-center rounded-lm-sm border border-lm-border bg-lm-surface text-lm-caption text-lm-text-muted md:grid"
        :class="{ 'md:!hidden': collapsed }"
      >/</kbd>
      <svg class="shrink-0 text-lm-icon-subtle" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>

    <!-- Fila de estado: frescura, acceso al mosaico y el botón de detalle.
         Fuera del <button> de arriba: un <a> dentro de un <button> es HTML
         inválido, y de paso el nombre accesible del botón queda limpio (D56). -->
    <div
      class="flex w-full flex-wrap items-center gap-2"
      :class="{ 'md:w-auto md:flex-nowrap': collapsed }"
    >
      <FreshnessBadge
        v-if="radar"
        :last-seen-at="radar.last_seen_at"
        class="md:hidden"
        :class="{ 'md:!inline-flex': collapsed }"
      />
      <NuxtLink
        v-if="mosaicPath"
        data-testid="mosaic-enter-link"
        :to="mosaicPath"
        class="inline-flex min-h-lm-touch items-center rounded-full border border-lm-border bg-lm-surface px-3 text-lm-body-sm font-medium text-lm-accent underline-offset-2 shadow-lm-float hover:underline md:border-0 md:bg-transparent md:px-2 md:shadow-none"
        :class="{ 'md:!hidden': collapsed }"
      >
        {{ t('chip.mosaicLink') }}
      </NuxtLink>
      <button
        type="button"
        data-testid="radar-chip-details-toggle"
        class="inline-flex h-8 items-center rounded-full border border-lm-border bg-lm-surface px-2.5 text-lm-caption text-lm-text-muted shadow-lm-float md:ml-auto md:shadow-none"
        :class="collapsed ? 'md:h-9 md:w-9 md:justify-center md:border-0 md:px-0' : ''"
        :aria-expanded="detailsOpen"
        aria-controls="radar-chip-details"
        :aria-label="collapsed ? t('chip.detailsExpand') : undefined"
        @click="toggleDetails"
      >
        <!-- Plegado se queda en icono, como los botones de la barra de arriba
             a la derecha: «Mostrar paleta y detalles» son 160 px de una línea
             que existe justo para no ocupar sitio. -->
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
        class="w-full space-y-2 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm shadow-lm-float md:rounded-none md:border-0 md:p-0 md:shadow-none"
      >
        <!-- «Bajo el cursor»: en escritorio es el bloque principal del panel;
             en móvil el mismo dato llega por la tarjeta de tocar el mapa. -->
        <!-- en escritorio, una ficha más: mismo fondo que las de abajo -->
        <div class="md:rounded-lm-md md:bg-lm-surface-muted md:px-3 md:py-2">
          <p class="hidden text-lm-caption uppercase tracking-wide text-lm-text-muted md:block">
            {{ t('chip.underCursor') }}
          </p>
          <div class="flex items-baseline justify-between gap-3">
            <dt class="shrink-0 text-lm-text-muted md:hidden">{{ t('chip.cursorValueLabel') }}</dt>
            <dd data-testid="cursor-value" class="font-mono md:text-lm-title">{{ cursorLabel ?? '—' }}</dd>
            <dd data-testid="cursor-latlon" class="truncate font-mono text-lm-caption text-lm-text-muted">
              {{ cursorLatLonLabel ?? '—' }}
            </dd>
          </div>
        </div>

        <!-- Rejilla de tres: barrido, elevación y modo VCP. Antes eran dos
             columnas en un `justify-between` y a 328 px se montaban una sobre
             otra — se vio en la captura de escritorio, no en un test. -->
        <div class="grid grid-cols-[1.5fr_1fr_1fr] gap-2">
          <div class="min-w-0 rounded-lm-md bg-lm-surface-muted px-2 py-1.5">
            <dt class="truncate text-lm-caption text-lm-text-muted">{{ t('map.point.sweep') }}</dt>
            <dd data-testid="raster-vol-time" class="font-mono text-lm-body-sm text-lm-text">
              {{ volTimeParts?.time ?? '—' }}
            </dd>
            <dd data-testid="raster-vol-date" class="truncate font-mono text-lm-caption text-lm-text-muted">
              {{ volTimeParts?.date ?? '' }}
            </dd>
          </div>
          <div class="min-w-0 rounded-lm-md bg-lm-surface-muted px-2 py-1.5">
            <dt class="truncate text-lm-caption text-lm-text-muted">{{ t('map.point.elevation') }}</dt>
            <dd class="font-mono text-lm-body-sm text-lm-text">
              {{ raster.el_angle != null ? `${raster.el_angle}°` : '—' }}
            </dd>
          </div>
          <button
            type="button"
            data-testid="vcp-help-button"
            class="min-w-0 rounded-lm-md bg-lm-surface-muted px-2 py-1.5 text-left"
            :aria-label="t('chip.vcpHelpAriaLabel')"
            :disabled="raster.vcp == null"
            @click="vcpInfoModal?.open()"
          >
            <span class="flex items-center gap-1 text-lm-caption text-lm-text-muted">
              <span class="truncate">{{ t('map.point.vcp') }}</span>
              <span v-if="raster.vcp != null" aria-hidden="true" class="text-lm-accent">ⓘ</span>
            </span>
            <span class="block font-mono text-lm-body-sm text-lm-text">{{ raster.vcp ?? '—' }}</span>
          </button>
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
