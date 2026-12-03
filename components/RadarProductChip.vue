<script setup lang="ts">
// Chip flotante top-left (D36): reemplaza el <header> fijo + los selects de
// radar/producto + el bloque de estado del raster que vivían en el aside
// izquierdo. Identidad + estado de lo que se está mirando; los controles de
// qué se dibuja ENCIMA del mapa viven en LayersMenu.vue, no acá.
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Radar, Product, RasterMeta } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import { rasterProductDef } from '#shared/products'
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
  /** paleta de colores on/off (LayersMenu) — controla la leyenda de abajo */
  showPalette: boolean
  units: UnitsPref
  /** ruta al mosaico que incluye este sitio (D43/P4); null = no pertenece a ninguno */
  mosaicPath?: string | null
}>()

defineEmits<{
  'select-site': [event: Event]
  'select-product': [event: Event]
}>()

const { t } = useI18n()
const productLabel = useProductLabel()

// Un solo control de despliegue (D56). Antes había dos en una tarjeta de 216 px
// de ancho: `⌄` abría los selectores y un botón ⓘ aparte abría el bloque de
// estado. El ⓘ costaba 44 px de los 190 útiles (23 %) para exponer un panel que
// de todas formas se apila bajo el otro. Ahora `expanded` gobierna los dos; en
// `md:` el bloque de estado sigue visible siempre, como antes.
const expanded = ref(false)
// Dos controles independientes:
//  1. Tocar la cabecera abre los selectores (`expanded`) y se esconden solos a
//     los pocos segundos; el temporizador se pausa mientras el puntero o el
//     foco estén dentro del panel, y se rearma tras elegir.
//  2. El botón de la fila de estado (solo md+) colapsa/expande los paneles de
//     debajo — estado del raster y leyenda (`detailsOpen`). Nace abierto.
const detailsOpen = ref(true)
const AUTO_HIDE_MS = 4000
let hideTimer: ReturnType<typeof setTimeout> | null = null
function clearHideTimer() {
  if (hideTimer) { clearTimeout(hideTimer); hideTimer = null }
}
function armHideTimer() {
  clearHideTimer()
  if (expanded.value) hideTimer = setTimeout(() => { expanded.value = false; hideTimer = null }, AUTO_HIDE_MS)
}
function toggleSelectors() {
  expanded.value = !expanded.value
  if (expanded.value) armHideTimer()
  else clearHideTimer()
}
onBeforeUnmount(clearHideTimer)
const vcpInfoModal = ref<{ open: () => void }>()
const hasError = computed(() => Boolean(props.radarsError || props.rasterFetchError || !props.productDef))
</script>

<template>
  <div class="pointer-events-auto absolute left-4 top-4 z-20 w-auto md:w-80 max-w-[calc(100vw-9rem)] md:max-w-[calc(100vw-2rem)]">
    <div class="rounded-lg border border-slate-700 bg-slate-900/95 shadow-lg" :class="expanded ? 'rounded-b-none border-b-0' : ''">
      <!--
        Cabecera en dos filas, no en una (D56). El enlace a mosaico salió de la
        fila del título: ahí le quitaba 62 px de los 190 útiles a 360 px y el
        título se quedaba con 73, así que se cortaba en "AMX · ". En la fila de
        estado cabe junto a la hora y la insignia, y a 1280 px entra en el mismo
        renglón que ellas — el título recupera los 197 px que necesita y deja de
        truncarse también en escritorio. La fila de estado no puede vivir dentro
        del <button> porque lleva un <a>.
      -->
      <!--
        Escritorio (md+): rejilla de 2 filas — fila 1 título + enlace a mosaico,
        fila 2 hora + insignia + botón de detalles. El enlace existe DOS veces
        (nodo duplicado, como los ☰ del timebar): ningún CSS mueve un nodo de
        padre, y en móvil sigue en la fila de estado (D56). El botón y la fila
        de estado siguen siendo hermanos adyacentes.
      -->
      <div class="px-3 py-2 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-x-2">
        <button
          type="button"
          data-testid="radar-chip-toggle"
          class="flex min-h-11 w-full items-center gap-2.5 text-left md:col-start-1 md:row-start-1 md:min-h-0"
          :aria-expanded="expanded"
          aria-controls="radar-chip-selectors"
          @click="toggleSelectors"
        >
          <!-- sin `truncate`: a ningún ancho de móvil cabe el título en un
               renglón, y cortarlo deja "AMX · " sin producto. Envuelve. -->
          <span class="min-w-0 flex-1 text-sm font-bold">
            {{ radar?.icao ?? site }} · {{ productLabel(productDef, t('chip.noPaletteShort')) }}
          </span>
          <span class="shrink-0 text-slate-400" aria-hidden="true">{{ expanded ? '︿' : '⌄' }}</span>
        </button>

        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300 md:col-span-2 md:row-start-2 md:flex-nowrap">
          <span v-if="volTimeParts" class="font-mono font-semibold text-teal-400 md:whitespace-nowrap md:text-base md:leading-tight">{{ volTimeParts.time }}</span>
          <FreshnessBadge v-if="radar" :last-seen-at="radar.last_seen_at" class="ml-0" />
          <NuxtLink
            v-if="mosaicPath"
            :to="mosaicPath"
            data-testid="mosaic-enter-link"
            class="inline-flex min-h-11 items-center rounded bg-slate-800 px-1.5 py-1 text-[11px] text-teal-400 underline hover:bg-slate-700 md:hidden"
          >
            {{ t('chip.mosaicLink') }}
          </NuxtLink>
          <button
            type="button"
            data-testid="radar-chip-details-toggle"
            class="ml-auto hidden h-6 w-6 shrink-0 place-items-center rounded hover:bg-slate-700 md:grid"
            :class="detailsOpen ? 'bg-slate-700 text-teal-400' : 'bg-slate-800 text-slate-400'"
            :aria-expanded="detailsOpen"
            aria-controls="radar-chip-details"
            :aria-label="detailsOpen ? t('chip.detailsCollapse') : t('chip.detailsExpand')"
            :title="detailsOpen ? t('chip.detailsCollapse') : t('chip.detailsExpand')"
            @click="detailsOpen = !detailsOpen"
          >
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7" r="1" /></svg>
          </button>
        </div>
        <NuxtLink
          v-if="mosaicPath"
          :to="mosaicPath"
          data-testid="mosaic-enter-link-desktop"
          class="hidden items-center rounded bg-slate-800 px-1.5 py-1 text-[11px] text-teal-400 underline hover:bg-slate-700 md:col-start-2 md:row-start-1 md:inline-flex"
        >
          {{ t('chip.mosaicLink') }}
        </NuxtLink>
      </div>
    </div>

    <!-- selectores pegados al toggle: mismo card, sin gap -->
    <div
      v-if="expanded"
      id="radar-chip-selectors"
      class="space-y-3 rounded-b-lg border border-t border-slate-700 border-t-slate-700/60 bg-slate-900/95 p-3 text-sm shadow-lg"
      @pointerenter="clearHideTimer"
      @focusin="clearHideTimer"
      @pointerleave="armHideTimer"
      @focusout="armHideTimer"
      @change="armHideTimer"
    >
      <label class="block">
        <span class="mb-1 block text-slate-400">{{ t('chip.radarLabel') }}</span>
        <select
          :value="site"
          data-testid="radar-select"
          class="w-full rounded border border-slate-500 bg-slate-800 p-2"
          @change="$emit('select-site', $event)"
        >
          <option v-for="r in radars" :key="r.site_id" :value="r.site_id">
            {{ r.icao ?? r.site_id }}
          </option>
        </select>
      </label>

      <label class="block">
        <span class="mb-1 block text-slate-400">{{ t('chip.productLabel') }}</span>
        <select
          :value="String(product)"
          data-testid="product-select"
          class="w-full rounded border border-slate-500 bg-slate-800 p-2"
          @change="$emit('select-product', $event)"
        >
          <option v-for="p in rasterProducts" :key="p.code" :value="String(p.code)">
            {{ productLabel(rasterProductDef(p.code), p.mnemonic) }} ({{ p.mnemonic }})
          </option>
        </select>
      </label>
    </div>

    <!-- estado del raster: visible siempre en md+, y en móvil solo si la tarjeta
         está desplegada o si hay un error (un error nunca espera a un toque) -->
    <div
      id="radar-chip-details"
      class="mt-1.5 space-y-2"
      :class="[(expanded || hasError) ? 'block' : 'hidden', (detailsOpen || hasError) ? 'md:block' : 'md:hidden']"
    >
      <p
        v-if="radarsError"
        data-testid="radars-error"
        role="alert"
        class="rounded bg-amber-900/40 p-3 text-sm text-amber-200 shadow-lg"
      >
        {{ t('chip.radarsUnavailable', { detail: radarsError.statusMessage ?? radarsError.message }) }}
      </p>
      <p
        v-if="!productDef"
        data-testid="product-no-palette"
        role="alert"
        class="rounded bg-amber-900/40 p-3 text-sm text-amber-200 shadow-lg"
      >
        {{ t('chip.noPaletteCatalog') }}
      </p>
      <p
        v-if="rasterFetchError"
        data-testid="raster-error"
        role="alert"
        class="rounded bg-amber-900/40 p-3 text-sm text-amber-200 shadow-lg"
      >
        {{ t('chip.rasterFetchError', { detail: rasterFetchError }) }}
      </p>
      <p
        v-else-if="rasterEmpty"
        data-testid="raster-empty"
        role="status"
        class="rounded bg-slate-900/95 p-3 text-sm text-slate-400 shadow-lg"
      >
        {{ t('chip.rasterEmpty') }}
      </p>
      <dl
        v-else-if="raster"
        data-testid="raster-meta"
        class="space-y-1 rounded bg-slate-900/95 p-3 text-sm shadow-lg"
      >
        <div v-if="volTimeParts || raster.vcp != null || raster.el_angle != null" class="flex justify-between gap-4">
          <div v-if="volTimeParts" class="flex flex-col">
            <dd data-testid="raster-vol-time" class="font-mono text-lg font-semibold leading-tight">
              {{ volTimeParts.time }}
            </dd>
            <dd data-testid="raster-vol-date" class="font-mono text-xs text-slate-400">
              {{ volTimeParts.date }}
            </dd>
          </div>
          <div v-if="raster.vcp != null || raster.el_angle != null" class="flex flex-col items-start gap-0.5">
            <div v-if="raster.vcp != null" class="flex items-center gap-4">
              <dt class="text-slate-400">VCP</dt>
              <span class="flex items-center gap-1">
                <dd class="font-mono">{{ raster.vcp }}</dd>
                <button
                  type="button"
                  data-testid="vcp-help-button"
                  :aria-label="t('chip.vcpHelpAriaLabel')"
                  class="grid h-4 w-4 shrink-0 -translate-y-px place-items-center rounded-full bg-[#1565A8] text-[10px] font-bold leading-none text-white hover:brightness-110"
                  @click="vcpInfoModal?.open()"
                >
                  ?
                </button>
              </span>
            </div>
            <div v-if="raster.el_angle != null" class="flex gap-2">
              <dt class="text-slate-400">{{ t('chip.elevLabel') }}</dt>
              <dd class="font-mono">{{ raster.el_angle }}°</dd>
            </div>
          </div>
        </div>
        <div class="flex justify-between">
          <dt class="text-slate-400">{{ t('chip.cursorValueLabel') }}</dt>
          <dd data-testid="cursor-value" class="font-mono">{{ cursorLabel ?? '—' }}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-slate-400">{{ t('chip.latLonLabel') }}</dt>
          <dd data-testid="cursor-latlon" class="font-mono">{{ cursorLatLonLabel ?? '—' }}</dd>
        </div>
      </dl>

      <!-- leyenda de colores (D36→checkbox "Mostrar paleta de colores" en
           LayersMenu): debajo de lat/lon, no en la esquina inferior derecha -->
      <div
        v-if="showPalette && productDef"
        data-testid="legend-chip"
        class="rounded bg-slate-900/95 p-2 shadow-lg"
      >
        <MapLegend :palette="productDef.palette" :units="units" />
      </div>

      <!-- fallo de carga del COG: aviso aparte, no oculta la metadata -->
      <p
        v-if="cogError"
        data-testid="cog-error"
        role="alert"
        class="flex items-start gap-2 rounded bg-amber-900/40 p-3 text-sm text-amber-200 shadow-lg"
      >
        <span aria-hidden="true">⚠️</span>
        <span class="min-w-0 break-words">{{ cogError }}</span>
      </p>
    </div>

    <VcpInfoModal ref="vcpInfoModal" :vcp="raster?.vcp ?? null" />
  </div>
</template>
