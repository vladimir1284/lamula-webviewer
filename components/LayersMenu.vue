<script setup lang="ts">
// Capas (D62, enmienda D36/D58). Un solo botón arriba a la derecha abre una
// `LmSheet`: hoja a media altura en móvil —el mapa se sigue viendo, que es
// justo lo que hace falta mientras se encienden capas— y panel lateral en
// `md:`.
//
// Lo que se fue con el rediseño: el rail de pills que se plegaba a iconos a
// los 4 s (D58). Duplicaba el on/off de cuatro capas que ya estaban en el
// panel, y el auto-plegado por hover no existe en táctil.
//
// Lo que NO se movió todavía: el suavizado, la paleta, el día y los accesos a
// datos/preferencias/exportar/opinión siguen en esta hoja, bajo «Más». El
// brief los manda a un menú ⋯ aparte; eso llega con la barra superior de
// escritorio (F3), para no partir el chrome por la mitad en una fase.
import { computed, ref } from 'vue'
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

/** capas Natural Earth (#22): solo toggle, sin espaciado. Van plegadas tras el
 *  «+»; la que esté encendida se ve siempre, o no habría cómo apagarla. */
const GEO_ROWS = ['coast', 'borders', 'rivers'] as const
const geoOpen = ref(false)
const geoRows = computed(() => GEO_ROWS.filter(g => geoOpen.value || props.layers.includes(g)))

/** trazos de 24×24: cada icono dibuja lo que su capa pinta en el mapa */
const REFERENCE_ICON = {
  rings: 'M12 12h.01M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0',
  radials: 'M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4',
  grid: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
  coast: 'M5 3c0 6 7 4 7 9s-4 5-2 9M15 8q1.5-2 3 0t3 0M16 14q1.5-2 3 0t3 0',
  borders: 'M3 17l3-2M9 13l2-4M13.5 7.5l3 1M19 7l2-3M4 4h3M17 19h3',
  rivers: 'M13 3c-6 4 5 6 0 10s-2 5-4 8M21 6c-1 3-4 2-6 4M4 9c1 3 4 3 7 6',
} as const

const referenceRows = computed(() => [
  { id: 'rings' as const, value: props.ringsStep, options: RING_STEPS as readonly number[], suffix: ` ${unitLabel(props.units)}` },
  { id: 'radials' as const, value: props.radialsStep, options: RADIAL_STEPS as readonly number[], suffix: '°' },
  { id: 'grid' as const, value: props.gridStep, options: GRID_STEPS as readonly number[], suffix: '°' },
])

const emit = defineEmits<{
  'select-base': [base: BaseMapId]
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
  'open-panel': [panel: PanelId]
  'open-prefs': []
  'open-alerts': []
  'open-feedback': []
  'open-export': []
  'open-annotations': []
  'share': []
}>()

const open = ref(false)
const moreOpen = ref(false)

/** miniaturas del mapa base: aproximación del estilo, no una tesela real */
const BASE_SWATCH: Record<string, string> = {
  'osm': 'linear-gradient(170deg,#cfe3ef 0%,#cfe3ef 32%,#efeade 33%,#efeade 68%,#cfe3ef 69%)',
  'carto-voyager': 'linear-gradient(170deg,#bfe0ea 0%,#bfe0ea 32%,#f3efe4 33%,#f3efe4 68%,#bfe0ea 69%)',
  'carto-positron': 'linear-gradient(170deg,#dcdfe3 0%,#dcdfe3 32%,#fafafa 33%,#fafafa 68%,#dcdfe3 69%)',
  'carto-dark': 'linear-gradient(170deg,#0f1420 0%,#0f1420 32%,#222836 33%,#222836 68%,#0f1420 69%)',
}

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
  <!-- Botón de capas: 56×56 sobre el mapa en móvil, y dentro de la barra de
       herramientas en `md:` (misma altura que el resto de la barra). El
       estado activo lo dice el color, no un segundo control. -->
  <button
    v-if="!panelOpen"
    type="button"
    data-testid="layers-menu-toggle-mobile"
    class="pointer-events-auto absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-30 grid h-14 w-14 place-items-center rounded-lm-xl border shadow-lm-float transition-colors md:hidden"
    :class="open ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface text-lm-text'"
    :aria-label="t('layers.panel.title')"
    :aria-expanded="open"
    aria-controls="layers-menu"
    @click="open = !open"
  >
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  </button>

  <!-- Barra de escritorio (D62). Vive acá y no en la página porque todos sus
       emits ya pasaban por este componente; la página no se entera. -->
  <MapToolbar
    v-if="!panelOpen"
    :show-annotations="isRadar"
    :show-feedback="!demo"
    :show-alerts="!demo"
    :unread-feedback-count="unreadFeedbackCount ?? 0"
    @share="emit('share')"
    @export="openExport"
    @annotations="openAnnotations"
    @prefs="openPrefs"
    @alerts="openAlerts"
    @feedback="openFeedback"
  >
    <template #layers>
      <button
        type="button"
        data-testid="layers-menu-toggle"
        class="flex h-11 items-center gap-2 rounded-lm-xl border px-4 shadow-lm-float transition-colors"
        :class="open ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface text-lm-text'"
        :aria-expanded="open"
        aria-controls="layers-menu"
        @click="open = !open"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" />
        </svg>
        <span class="text-lm-body font-semibold">{{ t('layers.panel.title') }}</span>
      </button>
    </template>
  </MapToolbar>

  <!-- ⋯ de móvil: lo mismo que la barra de escritorio, en una hoja. -->
  <button
    v-if="!panelOpen"
    type="button"
    data-testid="more-menu-toggle"
    class="pointer-events-auto absolute right-3 top-[calc(5.25rem+env(safe-area-inset-top))] z-30 grid h-11 w-11 place-items-center rounded-full border border-lm-border bg-lm-surface text-lm-text shadow-lm-float md:hidden"
    :aria-label="t('map.toolbar.more')"
    :aria-expanded="moreOpen"
    aria-controls="more-sheet"
    @click="moreOpen = true"
  >
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
    </svg>
  </button>

  <MoreSheet
    :open="moreOpen"
    :show-annotations="isRadar"
    :show-feedback="!demo"
    :show-alerts="!demo"
    :unread-feedback-count="unreadFeedbackCount ?? 0"
    @close="moreOpen = false"
    @prefs="openPrefs"
    @annotations="openAnnotations"
    @export="openExport"
    @alerts="openAlerts"
    @feedback="openFeedback"
  />

  <LmSheet
    :open="open"
    testid="layers-menu"
    height="half"
    width="21.25rem"
    desktop-top="76px"
    :title="t('layers.panel.title')"
    :close-label="t('layers.panel.close')"
    @close="open = false"
  >
    <div class="space-y-4 text-lm-body-sm">

      <section>
        <h3 class="mb-2 text-lm-caption uppercase tracking-wide text-lm-text-muted">
          {{ t('layers.basemap.label') }}
        </h3>
        <!-- sin opción 'off': apagar la base es cosa de e2e/goldens
             (?base=off), no una elección de usuario -->
        <div class="grid grid-cols-4 gap-2">
          <button
            v-for="id in BASE_MAP_IDS"
            :key="id"
            type="button"
            :data-testid="`base-option-${id}`"
            :aria-pressed="(base === 'off' ? 'osm' : base) === id"
            class="flex flex-col items-center gap-1"
            @click="emit('select-base', id)"
          >
            <span
              class="block h-[52px] w-full rounded-lm-md border-2"
              :class="(base === 'off' ? 'osm' : base) === id ? 'border-lm-accent' : 'border-lm-border'"
              :style="{ background: BASE_SWATCH[id] }"
              aria-hidden="true"
            />
            <span
              class="text-lm-caption"
              :class="(base === 'off' ? 'osm' : base) === id ? 'font-semibold text-lm-accent' : 'text-lm-text-muted'"
            >{{ t(`layers.basemap.options.${id}`) }}</span>
          </button>
        </div>
      </section>

      <section v-if="hasPalette">
        <label class="block">
          <span class="mb-1 flex items-baseline justify-between">
            <span class="text-lm-caption uppercase tracking-wide text-lm-text-muted">{{ t('layers.opacity.label') }}</span>
            <span class="text-lm-body-sm tabular-nums text-lm-text-muted">{{ Math.round(opacity * 100) }} %</span>
          </span>
          <input
            :value="opacity"
            data-testid="opacity-slider"
            type="range"
            min="0"
            max="1"
            step="0.05"
            class="w-full accent-lm-accent"
            @input="emit('opacity-input', $event)"
          >
        </label>
      </section>

      <section>
        <h3 class="mb-2 text-lm-caption uppercase tracking-wide text-lm-text-muted">
          {{ t('layers.over.legend') }}
        </h3>
        <!-- rejilla 2×2: lo que se enciende sobre el radar. El encendido se
             dice con fondo, borde y un ✓ — no solo con color (WCAG 1.4.1). -->
        <div class="grid grid-cols-2 gap-2">
          <button
            v-if="!demo"
            type="button"
            data-testid="layer-toggle-lightning"
            :aria-pressed="layers.includes('lightning')"
            class="flex min-h-14 items-center gap-2 rounded-lm-lg border px-3 py-2 text-left"
            :class="layers.includes('lightning') ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface-muted text-lm-text'"
            @click="emit('toggle-layer', 'lightning')"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" /></svg>
            <span class="min-w-0 flex-1 text-lm-body">{{ t('layers.lightning.title') }}</span>
            <span v-if="layers.includes('lightning')" aria-hidden="true">✓</span>
          </button>

          <button
            v-if="!demo"
            type="button"
            data-testid="layer-toggle-wind"
            :aria-pressed="layers.includes('wind')"
            class="flex min-h-14 items-center gap-2 rounded-lm-lg border px-3 py-2 text-left"
            :class="layers.includes('wind') ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface-muted text-lm-text'"
            @click="emit('toggle-layer', 'wind')"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3" /><path d="M3 13h15a3 3 0 1 1-3 3" /><path d="M3 18h7" /></svg>
            <span class="min-w-0 flex-1 text-lm-body">{{ t('layers.wind.title') }}</span>
            <span v-if="layers.includes('wind')" aria-hidden="true">✓</span>
          </button>

          <button
            type="button"
            data-testid="sat-toggle"
            :aria-pressed="sat"
            class="flex min-h-14 items-center gap-2 rounded-lm-lg border px-3 py-2 text-left"
            :class="sat ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface-muted text-lm-text'"
            @click="emit('toggle-satellite')"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 17h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.7 3.7 0 0 0 6 17Z" /></svg>
            <span class="min-w-0 flex-1 text-lm-body">{{ t('layers.satellite.title') }}</span>
            <span v-if="sat" aria-hidden="true">✓</span>
          </button>

          <button
            type="button"
            data-testid="layer-toggle-cells"
            :aria-pressed="layers.includes('cells')"
            class="flex min-h-14 items-center gap-2 rounded-lm-lg border px-3 py-2 text-left"
            :class="layers.includes('cells') ? 'border-lm-accent bg-lm-accent-soft text-lm-accent' : 'border-lm-border bg-lm-surface-muted text-lm-text'"
            @click="emit('toggle-layer', 'cells')"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="m9 9 6 6M15 9l-6 6" /></svg>
            <span class="min-w-0 flex-1">
              <span class="block text-lm-body">{{ t('layers.phenomena.title') }}</span>
              <span v-if="isRadar" class="block text-lm-caption text-lm-text-muted">{{ t('layers.phenomena.meso') }}</span>
            </span>
            <span v-if="layers.includes('cells')" aria-hidden="true">✓</span>
          </button>
        </div>

        <!-- detalle de cada capa encendida, debajo de la rejilla -->
        <div class="mt-2 space-y-2">
          <template v-if="sat">
            <p v-if="satTimeLabel" data-testid="sat-time" class="font-mono text-lm-caption text-lm-text-muted">
              {{ satTimeLabel }}
            </p>
            <label class="block">
              <span class="mb-1 block text-lm-text-muted">{{ t('layers.satellite.variantLabel') }}</span>
              <select
                :value="satVariant"
                data-testid="sat-variant-select"
                class="w-full rounded-lm-sm border border-lm-border bg-lm-surface p-2"
                @change="emit('select-sat-variant', $event)"
              >
                <option value="ir">{{ t('layers.satellite.variantIr') }}</option>
                <option value="vis">{{ t('layers.satellite.variantVis') }}</option>
              </select>
            </label>
            <label class="block">
              <span class="mb-1 block text-lm-text-muted">{{ t('layers.satellite.opacityLabel') }}</span>
              <input
                :value="satOpacity"
                data-testid="sat-opacity-slider"
                type="range"
                min="0"
                max="1"
                step="0.05"
                class="w-full accent-lm-accent"
                @input="emit('sat-opacity-input', $event)"
              >
            </label>
            <p v-if="isRadar" class="text-lm-caption text-lm-text-muted">
              {{ t('layers.satellite.hiddenDuringAnimation') }}
            </p>
          </template>

          <template v-if="isRadar && layers.includes('cells')">
            <label class="flex min-h-lm-touch items-center gap-2 md:min-h-0">
              <input
                type="checkbox"
                data-testid="layer-toggle-track-past"
                :checked="layers.includes('trackPast')"
                @change="emit('toggle-layer', 'trackPast')"
              >
              <span>{{ t('layers.phenomena.trackPast') }}</span>
            </label>
            <label class="flex min-h-lm-touch items-center gap-2 md:min-h-0">
              <input
                type="checkbox"
                data-testid="layer-toggle-track-future"
                :checked="layers.includes('trackFuture')"
                @change="emit('toggle-layer', 'trackFuture')"
              >
              <span>{{ t('layers.phenomena.trackFuture') }}</span>
            </label>
          </template>
          <label v-if="isRadar" class="flex min-h-lm-touch items-center gap-2 md:min-h-0">
            <input
              type="checkbox"
              data-testid="layer-toggle-meso"
              :checked="layers.includes('meso')"
              @change="emit('toggle-layer', 'meso')"
            >
            <span>{{ t('layers.phenomena.meso') }}</span>
          </label>
          <p v-if="overlayJoinInfo" data-testid="overlay-info" class="text-lm-caption text-lm-text-muted">
            {{ overlayJoinInfo }}
          </p>

          <template v-if="layers.includes('wind')">
            <label class="block">
              <span class="mb-1 block text-lm-text-muted">{{ t('layers.wind.levelLabel') }}</span>
              <select
                :value="windLevel"
                data-testid="wind-level-select"
                class="w-full rounded-lm-sm border border-lm-border bg-lm-surface p-2"
                @change="emit('select-wind-level', $event)"
              >
                <option v-for="level in WIND_LEVELS" :key="level" :value="level">
                  {{ t(`layers.wind.levels.${level}`) }}
                </option>
              </select>
            </label>
            <p v-if="windInfo" data-testid="wind-info" class="text-lm-caption text-lm-text-muted">
              {{ windInfo }}
            </p>
            <p v-if="isRadar" class="text-lm-caption text-lm-text-muted">
              {{ t('layers.wind.hiddenDuringAnimation') }}
            </p>
          </template>

          <template v-if="layers.includes('lightning')">
            <p v-if="lightningInfo" data-testid="lightning-info" class="text-lm-caption text-lm-text-muted">
              {{ lightningInfo }}
            </p>
            <p v-if="isRadar" class="text-lm-caption text-lm-text-muted">
              {{ t('layers.lightning.hiddenDuringAnimation') }}
            </p>
          </template>
        </div>
      </section>

      <section v-if="isRadar" data-testid="reference-fieldset">
        <h3 class="mb-2 text-lm-caption uppercase tracking-wide text-lm-text-muted">
          {{ t('layers.reference.legend') }}
        </h3>
        <div id="reference-chips" class="flex flex-wrap gap-2">
          <LmToggleChip
            v-for="row in referenceRows"
            :key="row.id"
            :data-testid="`layer-toggle-${row.id}`"
            :pressed="layers.includes(row.id)"
            @toggle="emit('toggle-layer', row.id)"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="REFERENCE_ICON[row.id]" /></svg>
            {{ t(`layers.reference.${row.id}`) }}
          </LmToggleChip>
          <LmToggleChip
            v-for="g in geoRows"
            :key="g"
            :data-testid="`layer-toggle-${g}`"
            :pressed="layers.includes(g)"
            @toggle="emit('toggle-layer', g)"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="REFERENCE_ICON[g]" /></svg>
            {{ t(`layers.reference.${g}`) }}
          </LmToggleChip>
          <button
            type="button"
            data-testid="reference-more-toggle"
            class="inline-grid h-9 w-9 place-items-center rounded-full border border-lm-border bg-lm-surface-muted text-lm-text transition-colors hover:bg-lm-surface"
            :aria-label="geoOpen ? t('layers.reference.less') : t('layers.reference.more')"
            :title="geoOpen ? t('layers.reference.less') : t('layers.reference.more')"
            :aria-expanded="geoOpen"
            aria-controls="reference-chips"
            @click="geoOpen = !geoOpen"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path :d="geoOpen ? 'M5 12h14' : 'M12 5v14M5 12h14'" />
            </svg>
          </button>
        </div>
        <!-- el espaciado solo aparece para lo que esté encendido: tres selects
             permanentes para capas apagadas eran ruido -->
        <div v-for="row in referenceRows.filter(r => layers.includes(r.id))" :key="`step-${row.id}`" class="mt-2">
          <label class="flex min-h-lm-touch items-center justify-between gap-2 text-lm-caption text-lm-text-muted md:min-h-0">
            <span>{{ t(`layers.reference.${row.id}`) }} · {{ t('layers.reference.step') }}</span>
            <select
              :data-testid="`reference-step-${row.id}`"
              class="rounded-lm-sm border border-lm-border bg-lm-surface px-2 py-1 text-lm-text"
              :value="row.value"
              @change="emit('select-reference-step', row.id, Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="o in row.options" :key="o" :value="o">{{ o }}{{ row.suffix }}</option>
            </select>
          </label>
        </div>
      </section>

      <fieldset v-if="isRadar" class="rounded-lm-md bg-lm-surface-muted p-3">
        <legend class="px-1 text-lm-text-muted">{{ t('layers.data.legend') }}</legend>
        <div class="flex gap-2">
          <button
            type="button"
            data-testid="panel-open-cells"
            class="flex min-h-lm-touch flex-1 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface px-2 py-1.5 hover:bg-lm-surface-muted md:min-h-0"
            @click="openPanel('cells')"
          >
            {{ t('layers.data.cells') }}
          </button>
          <button
            type="button"
            data-testid="panel-open-trend"
            class="flex min-h-lm-touch flex-1 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface px-2 py-1.5 hover:bg-lm-surface-muted md:min-h-0"
            @click="openPanel('trend')"
          >
            {{ t('layers.data.trend') }}
          </button>
          <button
            type="button"
            data-testid="vwp-open"
            class="flex min-h-lm-touch flex-1 items-center justify-center rounded-lm-sm border border-lm-border bg-lm-surface px-2 py-1.5 hover:bg-lm-surface-muted md:min-h-0"
            @click="openPanel('vwp')"
          >
            {{ t('layers.data.vwp') }}
          </button>
        </div>
      </fieldset>


      <section v-if="hasPalette && isRadar" class="space-y-2">
        <h3 class="text-lm-caption uppercase tracking-wide text-lm-text-muted">
          {{ t('layers.more.legend') }}
        </h3>
        <label class="flex min-h-lm-touch items-center gap-2 md:min-h-0" :class="{ 'opacity-50': animationEngaged }">
          <input
            type="checkbox"
            data-testid="smooth-toggle"
            :checked="smooth"
            :disabled="animationEngaged"
            @change="emit('toggle-smooth', $event)"
          >
          <span>{{ t('layers.smooth.toggle') }}</span>
        </label>
        <label
          v-if="smooth"
          class="block"
          :class="{ 'opacity-50': animationEngaged }"
        >
          <span class="mb-1 block text-lm-text-muted">{{ t('layers.smooth.radiusLabel') }}</span>
          <select
            data-testid="smooth-radius-select"
            :value="smoothRadius"
            :disabled="animationEngaged"
            class="w-full rounded-lm-sm border border-lm-border bg-lm-surface p-2"
            @change="emit('select-smooth-radius', $event)"
          >
            <option value="1">{{ t('layers.smooth.radius1') }}</option>
            <option value="2">{{ t('layers.smooth.radius2') }}</option>
            <option value="4">{{ t('layers.smooth.radius4') }}</option>
            <option value="8">{{ t('layers.smooth.radius8') }}</option>
          </select>
        </label>
        <p v-if="animationEngaged" class="text-lm-caption text-lm-text-muted">
          {{ t('layers.smooth.disabledDuringAnimation') }}
        </p>
      </section>

      <section v-if="hasPalette">
        <label class="flex min-h-lm-touch items-center gap-2 md:min-h-0">
          <input
            type="checkbox"
            data-testid="show-palette-toggle"
            :checked="showPalette"
            @change="emit('toggle-show-palette', $event)"
          >
          <span>{{ t('layers.palette.toggle') }}</span>
        </label>
      </section>
    </div>
  </LmSheet>
</template>
