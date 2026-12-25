<script setup lang="ts">
// Menú de capas único y flotante (D36): reemplaza el resto del aside
// izquierdo (todo salvo identidad/estado del raster, que vive en
// RadarProductChip.vue) — mapa base, opacidad, suavizado, satélite,
// fenómenos, viento, rayos, día, y los 3 accesos a datos (Celdas/Tendencia/
// VWP) que antes eran el rail derecho + el botón del aside. Un solo árbol
// DOM: el contenido no se duplica entre escritorio/mobile, solo cambia de
// posición vía clases responsive de Tailwind (md:) — sin composable de
// media query (SSR + matchMedia meten flash de hidratación; CSS puro no).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BaseMapId } from '#shared/basemaps'
import { BASE_MAP_IDS } from '#shared/basemaps'
import type { WindLevel } from '#shared/contract'
import { WIND_LEVELS } from '#shared/contract'
import type { OverlayLayerId, PanelId } from '../machines/overlay'
import { GRID_STEPS, RADIAL_STEPS, RING_STEPS, unitLabel } from '../utils/map/reference-geometry'
import type { RangeUnits } from '../utils/map/reference-geometry'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  /** 'mosaic' (D48) oculta lo que no existe en la vista de mosaico
      (meso/trayectorias, Tendencia/VWP, anotaciones y el suavizado del
      raster) — el resto del menú es EL MISMO componente, para que las dos
      vistas se vean y se operen igual. Satélite, viento y rayos SÍ existen
      en las dos desde D49; el export de imagen/animación desde D61. */
  variant?: 'radar' | 'mosaic'
  base: BaseMapId
  /** true con el dock de Datos abierto (D37): oculta también los pills
      flotantes (Menú/Satélite/...) — comparten el mismo rincón superior
      derecho que el botón cerrar de DataModal.vue y lo tapaban (subtree
      intercepts pointer events en e2e) */
  panelOpen: boolean
  /** false cuando el producto activo no tiene paleta en el catálogo (D36):
      oculta opacidad/suavizado, que no aplican sin paleta — igual que el
      antiguo v-if="productDef" del aside */
  hasPalette: boolean
  opacity: number
  smooth?: boolean
  smoothRadius?: 1 | 2 | 4 | 8
  showPalette: boolean
  animationEngaged?: boolean
  sat?: boolean
  satVariant?: 'ir' | 'vis'
  satOpacity?: number
  satTimeLabel?: string | null
  /** en 'mosaic' solo se honra 'cells' (ver MOSAIC_LAYERS) */
  layers: OverlayLayerId[]
  windLevel?: WindLevel
  /** Plano demo (lamula-jobs): sin viento ni rayos (no hay GFS/GLM archivados) y sin feedback (no hay base de feedback) */
  demo?: boolean
  windInfo?: string | null
  lightningInfo?: string | null
  /** overlays de referencia (#21): unidades y espaciados vigentes */
  units?: RangeUnits
  ringsStep?: number
  radialsStep?: number
  gridStep?: number
  overlayJoinInfo?: string | null
  availableDays: string[]
  day: string
  unreadFeedbackCount?: number
}>(), {
  variant: 'radar',
  smooth: false,
  smoothRadius: 1,
  animationEngaged: false,
  sat: false,
  satVariant: 'ir',
  satOpacity: 0.6,
  satTimeLabel: null,
  windLevel: '10m',
  demo: false,
  windInfo: null,
  lightningInfo: null,
  units: 'imperial',
  ringsStep: 50,
  radialsStep: 30,
  gridStep: 1,
  overlayJoinInfo: null,
  unreadFeedbackCount: 0,
})

/** la vista de mosaico no tiene meso/trayectorias/tendencia/VWP,
 * anotaciones ni suavizado del raster (MosaicMap.vue) */
const isRadar = computed(() => props.variant === 'radar')

/** capas Natural Earth (#22): solo toggle, sin espaciado */
const geoRows = ['coast', 'borders', 'rivers'] as const

const referenceRows = computed(() => [
  { id: 'rings' as const, value: props.ringsStep, options: RING_STEPS as readonly number[], suffix: ` ${unitLabel(props.units)}` },
  { id: 'radials' as const, value: props.radialsStep, options: RADIAL_STEPS as readonly number[], suffix: '°' },
  { id: 'grid' as const, value: props.gridStep, options: GRID_STEPS as readonly number[], suffix: '°' },
])

const emit = defineEmits<{
  'select-base': [event: Event]
  'opacity-input': [event: Event]
  'toggle-smooth': [event: Event]
  'select-smooth-radius': [event: Event]
  'toggle-show-palette': [event: Event]
  'toggle-satellite': []
  'select-sat-variant': [event: Event]
  'sat-opacity-input': [event: Event]
  'toggle-layer': [layer: OverlayLayerId]
  'select-wind-level': [event: Event]
  'select-reference-step': [kind: 'rings' | 'radials' | 'grid', value: number]
  'select-day': [day: string]
  'open-panel': [panel: PanelId]
  'open-prefs': []
  'open-alerts': []
  'open-feedback': []
  'open-export': []
  'open-annotations': []
}>()

const open = ref(false)

// Pills de escritorio (y el botón Menú, solo en md+: en móvil no hay hover
// que lo despliegue y plegado mediría 36 px, bajo el mínimo táctil de 44):
// pasados 4 s solo quedan los iconos; hover/foco en cualquiera los despliega
// todos. SSR renderiza expandido (sin parpadeo).
const PILLS_COMPACT_DELAY_MS = 4000
const pillsCompact = ref(false)
let pillsTimer: ReturnType<typeof setTimeout> | null = null

function clearPillsTimer() {
  if (pillsTimer) clearTimeout(pillsTimer)
  pillsTimer = null
}
function schedulePillsCompact() {
  clearPillsTimer()
  pillsTimer = setTimeout(() => { pillsCompact.value = true }, PILLS_COMPACT_DELAY_MS)
}
function expandPills() {
  clearPillsTimer()
  pillsCompact.value = false
}
onMounted(schedulePillsCompact)
onBeforeUnmount(clearPillsTimer)
// Abrir el menú o el dock de datos desmonta los pills (`v-if`) con el puntero
// dentro: nunca llega `pointerleave`, y al volver quedarían desplegados para
// siempre. Se rearma el plegado cuando reaparecen.
watch(() => open.value || Boolean(props.panelOpen), (hidden) => {
  if (hidden) clearPillsTimer()
  else schedulePillsCompact()
})

function openPanel(panel: PanelId) {
  open.value = false
  emit('open-panel', panel)
}

function openPrefs() {
  open.value = false
  emit('open-prefs')
}

function openAlerts() {
  open.value = false
  emit('open-alerts')
}

function openFeedback() {
  open.value = false
  emit('open-feedback')
}

function openExport() {
  open.value = false
  emit('open-export')
}

function openAnnotations() {
  open.value = false
  emit('open-annotations')
}
</script>

<template>
  <!-- Rail de pills (D36, referencia image.png): botón único "☰ Capas" +
       accesos rápidos a satélite/fenómenos/viento/rayos. Los pills solo se
       muestran con el panel cerrado — al abrir, cada uno pasa a encabezar
       su sección dentro del panel (ver fieldsets abajo), checkbox y todo,
       así el on/off vive en un solo lugar y no hay dos controles para el
       mismo estado compitiendo por espacio. Todo el grupo (botón + pills)
       se oculta con el panel abierto (D37) — cerrar ahí es cosa del header
       "Capas ✕" del panel, no de este botón. También se oculta con el dock
       de Datos abierto (D37, `panelOpen`): mismo rincón superior derecho
       que su botón cerrar. -->
  <div
    v-if="!open && !panelOpen"
    class="group/pills absolute right-4 top-4 flex flex-col items-end gap-2"
    :data-compact="pillsCompact"
    @pointerenter="expandPills"
    @pointerleave="schedulePillsCompact"
    @focusin="expandPills"
    @focusout="schedulePillsCompact"
  >
    <button
      type="button"
      data-testid="layers-menu-toggle"
      class="pointer-events-auto relative z-50 flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/95 py-1.5 pl-4 pr-1.5 text-sm font-bold shadow-lg transition-all md:group-data-[compact=true]/pills:gap-0 md:group-data-[compact=true]/pills:border-0 md:group-data-[compact=true]/pills:bg-transparent md:group-data-[compact=true]/pills:p-0 md:group-data-[compact=true]/pills:shadow-none"
      :aria-expanded="open"
      aria-controls="layers-menu-dock"
      @click="open = !open"
    >
      <span class="overflow-hidden whitespace-nowrap transition-all duration-200 max-w-[10rem] md:group-data-[compact=true]/pills:max-w-0 md:group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.menu') }}</span>
      <span
        class="flex h-8 w-8 md:group-data-[compact=true]/pills:h-9 md:group-data-[compact=true]/pills:w-9 transition-all items-center justify-center rounded-full bg-red-600 text-base leading-none text-white"
        aria-hidden="true"
      >☰</span>
    </button>

    <div class="hidden md:flex md:flex-col md:items-end md:gap-2">
      <button
        v-if="!demo"
        type="button"
        data-testid="feedback-pill"
        class="pointer-events-auto relative z-50 flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/95 h-9 pl-4 pr-3 text-sm transition-all group-data-[compact=true]/pills:w-9 group-data-[compact=true]/pills:gap-0 group-data-[compact=true]/pills:justify-center group-data-[compact=true]/pills:p-0 font-bold shadow-lg hover:bg-slate-800"
        @click="openFeedback"
      >
        <span class="whitespace-nowrap overflow-hidden transition-all duration-200 max-w-[10rem] group-data-[compact=true]/pills:max-w-0 group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.feedback') }}</span>
        <span
          v-if="unreadFeedbackCount && unreadFeedbackCount > 0"
          data-testid="feedback-unread-badge"
          class="absolute right-1 top-1 flex h-2.5 w-2.5 rounded-full bg-red-500"
        />
        <span class="text-base">💬</span>
      </button>

      <label
        class="group pointer-events-auto relative z-50 flex w-auto max-w-[calc(100vw-2rem)] items-center justify-end rounded-full border border-slate-700 bg-slate-900/70 h-10 pl-4 pr-11 text-right transition-all group-data-[compact=true]/pills:h-9 group-data-[compact=true]/pills:pl-0 group-data-[compact=true]/pills:pr-9 group-data-[compact=true]/pills:border-0 group-data-[compact=true]/pills:bg-transparent group-data-[compact=true]/pills:shadow-none text-sm shadow-lg has-[:checked]:bg-slate-900 has-[:checked]:font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-400"
      >
        <span class="whitespace-nowrap overflow-hidden transition-all duration-200 max-w-[10rem] group-data-[compact=true]/pills:max-w-0 group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.satellite') }}</span>
        <LayerIcon kind="sat" class="absolute -right-1 top-1/2 -translate-y-1/2 rounded-full ring-2 ring-slate-900 transition-all grayscale group-has-[:checked]:grayscale-0 group-data-[compact=true]/pills:right-0 group-data-[compact=true]/pills:ring-0" />
        <input
          type="checkbox"
          class="absolute inset-0 z-10 cursor-pointer opacity-0"
          data-testid="sat-toggle-pill"
          :checked="sat"
          @change="emit('toggle-satellite')"
        >
      </label>

      <label
        class="group pointer-events-auto relative z-50 flex w-auto max-w-[calc(100vw-2rem)] items-center justify-end rounded-full border border-slate-700 bg-slate-900/70 h-10 pl-4 pr-11 text-right transition-all group-data-[compact=true]/pills:h-9 group-data-[compact=true]/pills:pl-0 group-data-[compact=true]/pills:pr-9 group-data-[compact=true]/pills:border-0 group-data-[compact=true]/pills:bg-transparent group-data-[compact=true]/pills:shadow-none text-sm shadow-lg has-[:checked]:bg-slate-900 has-[:checked]:font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-400"
      >
        <span class="whitespace-nowrap overflow-hidden transition-all duration-200 max-w-[10rem] group-data-[compact=true]/pills:max-w-0 group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.phenomena') }}</span>
        <LayerIcon kind="cells" class="absolute -right-1 top-1/2 -translate-y-1/2 rounded-full ring-2 ring-slate-900 transition-all grayscale group-has-[:checked]:grayscale-0 group-data-[compact=true]/pills:right-0 group-data-[compact=true]/pills:ring-0" />
        <input
          type="checkbox"
          class="absolute inset-0 z-10 cursor-pointer opacity-0"
          data-testid="layer-toggle-cells-pill"
          :checked="layers.includes('cells')"
          @change="emit('toggle-layer', 'cells')"
        >
      </label>

      <label
        v-if="!demo"
        class="group pointer-events-auto relative z-50 flex w-auto max-w-[calc(100vw-2rem)] items-center justify-end rounded-full border border-slate-700 bg-slate-900/70 h-10 pl-4 pr-11 text-right transition-all group-data-[compact=true]/pills:h-9 group-data-[compact=true]/pills:pl-0 group-data-[compact=true]/pills:pr-9 group-data-[compact=true]/pills:border-0 group-data-[compact=true]/pills:bg-transparent group-data-[compact=true]/pills:shadow-none text-sm shadow-lg has-[:checked]:bg-slate-900 has-[:checked]:font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-400"
      >
        <span class="whitespace-nowrap overflow-hidden transition-all duration-200 max-w-[10rem] group-data-[compact=true]/pills:max-w-0 group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.wind') }}</span>
        <LayerIcon kind="wind" class="absolute -right-1 top-1/2 -translate-y-1/2 rounded-full ring-2 ring-slate-900 transition-all grayscale group-has-[:checked]:grayscale-0 group-data-[compact=true]/pills:right-0 group-data-[compact=true]/pills:ring-0" />
        <input
          type="checkbox"
          class="absolute inset-0 z-10 cursor-pointer opacity-0"
          data-testid="layer-toggle-wind-pill"
          :checked="layers.includes('wind')"
          @change="emit('toggle-layer', 'wind')"
        >
      </label>

      <label
        v-if="!demo"
        class="group pointer-events-auto relative z-50 flex w-auto max-w-[calc(100vw-2rem)] items-center justify-end rounded-full border border-slate-700 bg-slate-900/70 h-10 pl-4 pr-11 text-right transition-all group-data-[compact=true]/pills:h-9 group-data-[compact=true]/pills:pl-0 group-data-[compact=true]/pills:pr-9 group-data-[compact=true]/pills:border-0 group-data-[compact=true]/pills:bg-transparent group-data-[compact=true]/pills:shadow-none text-sm shadow-lg has-[:checked]:bg-slate-900 has-[:checked]:font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-teal-400"
      >
        <span class="whitespace-nowrap overflow-hidden transition-all duration-200 max-w-[10rem] group-data-[compact=true]/pills:max-w-0 group-data-[compact=true]/pills:opacity-0">{{ t('layers.pills.lightning') }}</span>
        <LayerIcon kind="lightning" class="absolute -right-1 top-1/2 -translate-y-1/2 rounded-full ring-2 ring-slate-900 transition-all grayscale group-has-[:checked]:grayscale-0 group-data-[compact=true]/pills:right-0 group-data-[compact=true]/pills:ring-0" />
        <input
          type="checkbox"
          class="absolute inset-0 z-10 cursor-pointer opacity-0"
          data-testid="layer-toggle-lightning-pill"
          :checked="layers.includes('lightning')"
          @change="emit('toggle-layer', 'lightning')"
        >
      </label>
    </div>
  </div>

  <!-- backdrop solo mobile (D37): en desktop el panel es dock, no overlay
       — no debe tapar ni cerrar por clic en el mapa. -->
  <div
    v-if="open"
    class="pointer-events-auto fixed inset-0 z-30 md:hidden"
    aria-hidden="true"
    @click="open = false"
  />

  <div
    v-if="open"
    id="layers-menu-dock"
    data-testid="layers-menu"
    class="pointer-events-auto fixed inset-x-0 bottom-0 top-12 z-40 overflow-y-auto rounded-t-2xl bg-slate-900 p-4 md:static md:z-auto md:h-full md:w-80 md:shrink-0 md:rounded-none md:border-l md:border-slate-700 md:bg-slate-900/95 md:p-3 md:shadow-lg"
  >
    <div class="mb-2 flex justify-center md:hidden" aria-hidden="true">
      <div class="h-1.5 w-12 rounded-full bg-slate-600" />
    </div>

    <div class="mb-3 flex items-center justify-between">
      <h2 class="text-sm font-bold">{{ t('layers.panel.title') }}</h2>
      <button
        type="button"
        data-testid="layers-menu-close"
        :aria-label="t('layers.panel.close')"
        class="flex h-11 w-11 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100 md:h-8 md:w-8"
        @click="open = false"
      >
        ✕
      </button>
    </div>

    <div class="space-y-4 text-sm">
      <label class="block">
        <span class="mb-1 block text-slate-400">{{ t('layers.basemap.label') }}</span>
        <!-- sin opción 'off': apagar la base es cosa de e2e/goldens (?base=off),
             no una elección de usuario; con base=off el select muestra el default -->
        <select
          :value="base === 'off' ? 'osm' : base"
          data-testid="base-select"
          class="w-full rounded border border-slate-500 bg-slate-800 p-2"
          @change="emit('select-base', $event)"
        >
          <option v-for="id in BASE_MAP_IDS" :key="id" :value="id">
            {{ t(`layers.basemap.options.${id}`) }}
          </option>
        </select>
      </label>

      <template v-if="hasPalette">
        <label class="block">
          <span class="mb-1 block text-slate-400">{{ t('layers.opacity.label') }}</span>
          <input
            :value="opacity"
            data-testid="opacity-slider"
            type="range"
            min="0"
            max="1"
            step="0.05"
            class="w-full"
            @input="emit('opacity-input', $event)"
          >
        </label>

        <label v-if="isRadar" class="flex min-h-11 items-center gap-2 md:min-h-0" :class="{ 'opacity-50': animationEngaged }">
          <input
            type="checkbox"
            data-testid="smooth-toggle"
            :checked="smooth"
            :disabled="animationEngaged"
            @change="emit('toggle-smooth', $event)"
          >
          <span>{{ t('layers.smooth.toggle') }}</span>
        </label>

        <label class="flex min-h-11 items-center gap-2 md:min-h-0">
          <input
            type="checkbox"
            data-testid="show-palette-toggle"
            :checked="showPalette"
            @change="emit('toggle-show-palette', $event)"
          >
          <span>{{ t('layers.palette.toggle') }}</span>
        </label>

        <label
          v-if="isRadar && smooth"
          class="block"
          :class="{ 'opacity-50': animationEngaged }"
        >
          <span class="mb-1 block text-slate-400">{{ t('layers.smooth.radiusLabel') }}</span>
          <select
            data-testid="smooth-radius-select"
            :value="smoothRadius"
            :disabled="animationEngaged"
            class="w-full rounded bg-slate-800 text-slate-100"
            @change="emit('select-smooth-radius', $event)"
          >
            <option value="1">{{ t('layers.smooth.radius1') }}</option>
            <option value="2">{{ t('layers.smooth.radius2') }}</option>
            <option value="4">{{ t('layers.smooth.radius4') }}</option>
            <option value="8">{{ t('layers.smooth.radius8') }}</option>
          </select>
        </label>

        <p v-if="isRadar && animationEngaged" class="text-xs text-slate-400">
          {{ t('layers.smooth.disabledDuringAnimation') }}
        </p>
      </template>

      <fieldset class="rounded bg-slate-800 p-3">
        <label class="flex min-h-11 cursor-pointer items-center justify-between md:min-h-0" :class="{ 'font-bold': sat }">
          <span class="flex items-center gap-2"><LayerIcon kind="sat" class="h-5 w-5" />{{ t('layers.satellite.title') }}</span>
          <input
            type="checkbox"
            data-testid="sat-toggle"
            :checked="sat"
            @change="emit('toggle-satellite')"
          >
        </label>
        <template v-if="sat">
          <p v-if="satTimeLabel" data-testid="sat-time" class="mt-2 font-mono text-xs text-slate-400">
            {{ satTimeLabel }}
          </p>
          <label class="mt-2 block">
            <span class="mb-1 block text-slate-400">{{ t('layers.satellite.variantLabel') }}</span>
            <select
              :value="satVariant"
              data-testid="sat-variant-select"
              class="w-full rounded border border-slate-500 bg-slate-800 p-2"
              @change="emit('select-sat-variant', $event)"
            >
              <option value="ir">{{ t('layers.satellite.variantIr') }}</option>
              <option value="vis">{{ t('layers.satellite.variantVis') }}</option>
            </select>
          </label>
          <label class="mt-2 block">
            <span class="mb-1 block text-slate-400">{{ t('layers.satellite.opacityLabel') }}</span>
            <input
              :value="satOpacity"
              data-testid="sat-opacity-slider"
              type="range"
              min="0"
              max="1"
              step="0.05"
              class="w-full"
              @input="emit('sat-opacity-input', $event)"
            >
          </label>
          <p v-if="isRadar" class="mt-1 text-xs text-slate-400">
            {{ t('layers.satellite.hiddenDuringAnimation') }}
          </p>
        </template>
      </fieldset>

      <fieldset class="rounded bg-slate-800 p-3">
        <label class="flex min-h-11 cursor-pointer items-center justify-between md:min-h-0" :class="{ 'font-bold': layers.includes('cells') }">
          <span class="flex items-center gap-2"><LayerIcon kind="cells" class="h-5 w-5" />{{ t('layers.phenomena.title') }}</span>
          <input
            type="checkbox"
            data-testid="layer-toggle-cells"
            :checked="layers.includes('cells')"
            @change="emit('toggle-layer', 'cells')"
          >
        </label>
        <template v-if="isRadar && layers.includes('cells')">
          <label class="mt-1 flex min-h-11 items-center gap-2 pl-4 md:min-h-0">
            <input
              type="checkbox"
              data-testid="layer-toggle-track-past"
              :checked="layers.includes('trackPast')"
              @change="emit('toggle-layer', 'trackPast')"
            >
            <span>{{ t('layers.phenomena.trackPast') }}</span>
          </label>
          <label class="mt-1 flex min-h-11 items-center gap-2 pl-4 md:min-h-0">
            <input
              type="checkbox"
              data-testid="layer-toggle-track-future"
              :checked="layers.includes('trackFuture')"
              @change="emit('toggle-layer', 'trackFuture')"
            >
            <span>{{ t('layers.phenomena.trackFuture') }}</span>
          </label>
        </template>
        <label v-if="isRadar" class="mt-1 flex min-h-11 items-center gap-2 md:min-h-0">
          <input
            type="checkbox"
            data-testid="layer-toggle-meso"
            :checked="layers.includes('meso')"
            @change="emit('toggle-layer', 'meso')"
          >
          <span>{{ t('layers.phenomena.meso') }}</span>
        </label>
        <p
          v-if="overlayJoinInfo"
          data-testid="overlay-info"
          class="mt-2 text-xs text-slate-400"
        >
          {{ overlayJoinInfo }}
        </p>
      </fieldset>

      <fieldset v-if="!demo" class="rounded bg-slate-800 p-3">
        <label class="flex min-h-11 cursor-pointer items-center justify-between md:min-h-0" :class="{ 'font-bold': layers.includes('wind') }">
          <span class="flex items-center gap-2"><LayerIcon kind="wind" class="h-5 w-5" />{{ t('layers.wind.title') }}<template v-if="layers.includes('wind')"> ({{ t(`layers.wind.levels.${windLevel}`) }})</template></span>
          <input
            type="checkbox"
            data-testid="layer-toggle-wind"
            :checked="layers.includes('wind')"
            @change="emit('toggle-layer', 'wind')"
          >
        </label>
        <template v-if="layers.includes('wind')">
          <label class="mt-2 block">
            <span class="mb-1 block text-slate-400">{{ t('layers.wind.levelLabel') }}</span>
            <select
              :value="windLevel"
              data-testid="wind-level-select"
              class="w-full rounded border border-slate-500 bg-slate-800 p-2"
              @change="emit('select-wind-level', $event)"
            >
              <option v-for="level in WIND_LEVELS" :key="level" :value="level">
                {{ t(`layers.wind.levels.${level}`) }}
              </option>
            </select>
          </label>
          <p
            v-if="windInfo"
            data-testid="wind-info"
            class="mt-2 text-xs text-slate-400"
          >
            {{ windInfo }}
          </p>
          <p v-if="isRadar" class="mt-1 text-xs text-slate-400">
            {{ t('layers.wind.hiddenDuringAnimation') }}
          </p>
        </template>
      </fieldset>

      <fieldset v-if="!demo" class="rounded bg-slate-800 p-3">
        <label class="flex min-h-11 cursor-pointer items-center justify-between md:min-h-0" :class="{ 'font-bold': layers.includes('lightning') }">
          <span class="flex items-center gap-2"><LayerIcon kind="lightning" class="h-5 w-5" />{{ t('layers.lightning.title') }}</span>
          <input
            type="checkbox"
            data-testid="layer-toggle-lightning"
            :checked="layers.includes('lightning')"
            @change="emit('toggle-layer', 'lightning')"
          >
        </label>
        <template v-if="layers.includes('lightning')">
          <p
            v-if="lightningInfo"
            data-testid="lightning-info"
            class="mt-2 text-xs text-slate-400"
          >
            {{ lightningInfo }}
          </p>
          <p v-if="isRadar" class="mt-1 text-xs text-slate-400">
            {{ t('layers.lightning.hiddenDuringAnimation') }}
          </p>
        </template>
      </fieldset>

      <fieldset v-if="isRadar" class="rounded bg-slate-800 p-3" data-testid="reference-fieldset">
        <legend class="px-1 text-slate-400">{{ t('layers.reference.legend') }}</legend>
        <label
          v-for="g in geoRows"
          :key="g"
          class="flex min-h-11 cursor-pointer items-center justify-between py-1 md:min-h-0"
          :class="{ 'font-bold': layers.includes(g) }"
        >
          <span>{{ t(`layers.reference.${g}`) }}</span>
          <input
            type="checkbox"
            :data-testid="`layer-toggle-${g}`"
            :checked="layers.includes(g)"
            @change="emit('toggle-layer', g)"
          >
        </label>
        <div v-for="row in referenceRows" :key="row.id" class="py-1">
          <label class="flex min-h-11 cursor-pointer items-center justify-between md:min-h-0" :class="{ 'font-bold': layers.includes(row.id) }">
            <span>{{ t(`layers.reference.${row.id}`) }}</span>
            <input
              type="checkbox"
              :data-testid="`layer-toggle-${row.id}`"
              :checked="layers.includes(row.id)"
              @change="emit('toggle-layer', row.id)"
            >
          </label>
          <label v-if="layers.includes(row.id)" class="mt-1 flex min-h-11 items-center justify-between gap-2 text-xs text-slate-400 md:min-h-0">
            <span>{{ t('layers.reference.step') }}</span>
            <select
              :data-testid="`reference-step-${row.id}`"
              class="rounded border border-slate-500 bg-slate-900 px-2 py-1 text-slate-100"
              :value="row.value"
              @change="emit('select-reference-step', row.id, Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="o in row.options" :key="o" :value="o">{{ o }}{{ row.suffix }}</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset v-if="isRadar" class="rounded bg-slate-800 p-3">
        <legend class="px-1 text-slate-400">{{ t('layers.data.legend') }}</legend>
        <div class="flex gap-2">
          <button
            type="button"
            data-testid="panel-open-cells"
            class="flex min-h-11 flex-1 items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openPanel('cells')"
          >
            {{ t('layers.data.cells') }}
          </button>
          <button
            type="button"
            data-testid="panel-open-trend"
            class="flex min-h-11 flex-1 items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openPanel('trend')"
          >
            {{ t('layers.data.trend') }}
          </button>
          <button
            type="button"
            data-testid="vwp-open"
            class="flex min-h-11 flex-1 items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openPanel('vwp')"
          >
            {{ t('layers.data.vwp') }}
          </button>
        </div>
      </fieldset>

      <fieldset class="rounded bg-slate-800 p-3">
        <legend class="px-1 text-slate-400">{{ isRadar ? t('layers.prefs.legendRadar') : t('layers.prefs.legendMosaic') }}</legend>
        <div class="flex flex-col gap-2">
          <button
            type="button"
            data-testid="prefs-open"
            class="flex min-h-11 w-full items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openPrefs"
          >
            {{ isRadar ? t('layers.prefs.openRadar') : t('layers.prefs.openMosaic') }}
          </button>
          <button
            v-if="isRadar"
            type="button"
            data-testid="annotations-open"
            class="flex min-h-11 w-full items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openAnnotations"
          >
            {{ t('layers.prefs.annotations') }}
          </button>
          <button
            type="button"
            data-testid="export-open"
            class="flex min-h-11 w-full items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openExport"
          >
            {{ t('layers.prefs.export') }}
          </button>
          <!-- El plano demo no tiene servidor de push detrás. -->
          <button
            v-if="!demo"
            type="button"
            data-testid="alerts-open"
            class="flex min-h-11 w-full items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openAlerts"
          >
            {{ t('layers.prefs.alerts') }}
          </button>
          <button
            v-if="!demo"
            type="button"
            data-testid="menu-feedback-open"
            class="flex min-h-11 w-full items-center justify-between rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 md:min-h-0"
            @click="openFeedback"
          >
            <span>{{ t('layers.prefs.feedback') }}</span>
            <span
              v-if="unreadFeedbackCount && unreadFeedbackCount > 0"
              class="h-2 w-2 rounded-full bg-red-500"
            />
          </button>
        </div>
      </fieldset>

      <DayPicker
        v-if="availableDays.length > 0"
        :days="availableDays"
        :model-value="day"
        @update:model-value="emit('select-day', $event)"
      />
    </div>
  </div>
</template>
