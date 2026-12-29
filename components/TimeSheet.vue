<script setup lang="ts">
// Hoja inferior fija con el tiempo (D62): reproducción, hora del barrido
// mostrado, ventana y velocidad, la barra de tiempo y la leyenda.
//
// Reemplaza al timebar flotante de D36/D58, que vivía suelto sobre el mapa.
// Lo que se usa a menudo —tiempo, reproducir, leyenda— va abajo, al alcance
// del pulgar; lo que se usa una vez por sesión queda arriba.
//
// No es un `LmSheet`: la hoja del tiempo está SIEMPRE visible, no se abre ni
// se cierra, así que no es un `<dialog>` ni necesita trampa de foco.
//
// **Dos disposiciones.** En móvil se apila: controles arriba, pista debajo,
// leyenda al final — el pulgar llega a todo y hay alto de sobra. En `md:` va
// TODO en una fila (controles · hora · pista · pastillas), que es lo que pide
// la maqueta de escritorio y lo que deja el chrome en 60 px en vez de 135:
// ahí el timebar compite con el mapa, no con el pulgar.
//
// El alto de escritorio está CLAVADO a 60 px porque tiene que coincidir con
// el de `LegendCard`, que está a su izquierda en la misma banda; un e2e
// compara los dos. El ancho es el 70 % del hueco que le deja la leyenda.
import { computed } from 'vue'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { Palette } from '#shared/products'
import type { ClockPref } from '../utils/time-display'
import { formatDay, formatHhmm, zoneLabel } from '../utils/time-display'
import type { ArchiveRange } from '../utils/timeline/archive'
import { durationParts } from '../utils/timeline/archive'
import type { Gap } from '../utils/timeline/gaps'
import type { UnitsPref } from '../utils/units'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  times: string[]
  current: string | null
  gaps: Gap[]
  canPrev: boolean
  canNext: boolean
  clock?: ClockPref
  playing: boolean
  /** oculta «Ir a ahora» (instancia de casos: datos históricos fijos) */
  hideLive?: boolean
  /** oculta el botón play/pause */
  showPlay?: boolean
  /** velocidad de la animación, para la pastilla «1×» */
  speed?: number
  /** paleta del producto activo; null = producto sin paleta en el catálogo */
  palette?: Palette | null
  /** la leyenda se puede apagar desde el menú de capas */
  showPalette?: boolean
  units?: UnitsPref
  /** true solo para productos de reflectividad: la leyenda añade palabras */
  withWords?: boolean
  /** plegada: solo queda el control para volver a abrirla */
  collapsed?: boolean
  /** intervalo del archivo activo (D65); null = día en curso */
  range?: ArchiveRange | null
  /** todas las observaciones del intervalo, quepan o no en la barra */
  rangeTimes?: string[]
  thinned?: boolean
  detail?: boolean
}>(), {
  clock: 'utc',
  hideLive: false,
  showPlay: true,
  speed: 1,
  palette: null,
  showPalette: true,
  units: 'imperial',
  withWords: false,
  collapsed: false,
  range: null,
  rangeTimes: () => [],
  thinned: false,
  detail: false,
})

const emit = defineEmits<{
  select: [iso: string]
  step: [dir: 1 | -1]
  toggle: []
  menu: []
  'toggle-collapsed': []
  /** abrir el selector de intervalo del archivo */
  'archive': []
  'exit-range': []
  'update:detail': [detail: boolean]
  /** llevar el tramo de la barra a otra parte del intervalo */
  'move-window': [target: { start: string, time: string }]
}>()

/** Hora grande del barrido que se está viendo. */
const timeLabel = computed(() => props.current ? formatHhmm(props.current, props.clock) : '—')
const zone = computed(() => props.current ? zoneLabel(props.current, props.clock) : '')

/** Fecha del barrido, en el renglón pequeño. */
const dateLabel = computed(() => props.current ? formatDay(props.current, props.clock, locale.value) : '')

/** Duración de la ventana dibujada: la pastilla «50 min» o «24 h». */
const windowLabel = computed(() => {
  const first = props.times[0]
  const last = props.times.at(-1)
  const ms = first && last ? naiveUtcToEpochMs(last) - naiveUtcToEpochMs(first) : 0
  const { unit, n } = durationParts(ms)
  return t(unit === 'minutes' ? 'timeline.windowMinutes' : 'timeline.windowHours', { n })
})

/** Las cuatro palabras de la leyenda, repartidas a lo ancho de la barra. */
const WORDS = ['light', 'moderate', 'strong', 'hail'] as const
</script>

<template>
  <!-- Plegada: una pastilla con la hora y el acceso para volver a abrirla.
       La hora sigue a la vista a propósito — plegar la barra es para ver más
       mapa, no para dejar de saber qué barrido se está mirando. -->
  <div v-if="collapsed" class="flex justify-center px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:justify-start md:pb-0">
    <button
      type="button"
      data-testid="timeline-show"
      :aria-label="t('timeline.show')"
      :aria-expanded="false"
      aria-controls="timeline"
      class="pointer-events-auto flex h-11 items-center gap-2 rounded-lm-xl border border-lm-border bg-lm-surface px-3 shadow-lm-float md:h-10"
      @click="emit('toggle-collapsed')"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" class="text-lm-text-muted">
        <path d="m6 15 6-6 6 6" />
      </svg>
      <span class="text-lm-body font-semibold tabular-nums text-lm-text">{{ timeLabel }}</span>
      <span class="text-lm-body-sm text-lm-text-muted">{{ zone }}</span>
    </button>
  </div>

  <div
    v-else
    id="timeline"
    data-testid="timeline"
    class="relative rounded-t-lm-sheet border-t border-lm-border bg-lm-surface px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-lm-sheet md:flex md:h-[60px] md:w-3/4 md:items-center md:max-lg:w-[calc(100%-2.5rem)] md:rounded-lm-panel md:border md:px-4 md:py-0 md:shadow-lm-float"
  >
    <!-- Pantalla baja (un móvil girado mide 640×360): la hoja se queda con lo
         imprescindible. Sin esto se comía 273 px de 360 — medido, no estimado
         (misma disciplina que D55). La condición es el ALTO del viewport, no
         el ancho: en vertical a 360 px hay sitio de sobra. -->
    <!-- El asa ES el control de plegado en móvil: ya parece agarradera de
         hoja, y así no cuesta un botón más en una fila que no tiene sitio.
         Va ABSOLUTA para no sumar alto — como fila costaba 12 px de los 142.
         Su objetivo táctil mide 24×80: los 24 px del mínimo de WCAG 2.5.8,
         no los 44 que D55 exige a los controles principales (reproducir y la
         pista), que es donde esos 44 se ganan el sitio. El equivalente de
         escritorio sí es un botón de la barra. Sobresale por arriba de la
         hoja: debajo está la hora, que abre el archivo (D65), y un asa encima
         plegaría la barra a quien la toca. Las filas van `relative` para
         ganarle en los 4 px que comparten. -->
    <button
      type="button"
      data-testid="timeline-hide-mobile"
      :aria-label="t('timeline.hide')"
      :aria-expanded="true"
      aria-controls="timeline"
      class="absolute left-1/2 -top-3 flex h-6 w-20 -translate-x-1/2 items-end justify-center pb-1.5 md:hidden [@media(max-height:420px)]:hidden"
      @click="emit('toggle-collapsed')"
    >
      <span class="h-1 w-9 rounded-full bg-lm-border" />
    </button>

    <!-- Intervalo del archivo (D65). En móvil es una fila más de la hoja; en
         `md:` flota encima para no romper los 60 px que comparte con la
         leyenda, sin pasar nunca del ancho de la barra. -->
    <TimelineRangeBar
      v-if="range"
      :range="range"
      :all="rangeTimes"
      :times="times"
      :current="current"
      :detail="detail"
      :thinned="thinned"
      :clock="clock"
      :hide-live="hideLive"
      class="relative mb-1 mt-1 md:absolute md:-left-px md:bottom-full md:m-0 md:mb-2 md:max-w-[calc(100%+2px)] md:rounded-lm-xl md:border md:border-lm-border md:bg-lm-surface md:p-1.5 md:shadow-lm-float [@media(max-height:420px)]:mt-1"
      :class="thinned ? 'md:w-[calc(100%+2px)]' : 'md:w-max'"
      @open="emit('archive')"
      @exit="emit('exit-range')"
      @move="emit('move-window', $event)"
      @update:detail="emit('update:detail', $event)"
    />

    <!-- Una sola fila en `md:`, dos en móvil. La pista lleva `w-full` para
         forzar el salto de línea debajo de `md` y `md:flex-1` para ponerse en
         la fila cuando hay sitio; las pastillas van al final con `order`. Un
         solo nodo por pieza: nada se duplica para cambiar de sitio. -->
    <div class="relative flex w-full flex-wrap items-center gap-x-2 gap-y-1 md:flex-nowrap md:gap-3">
      <div class="flex shrink-0 items-center gap-1">
        <LmIconButton
          :label="t('timeline.prevVolume')"
          size="float"
          :disabled="!canPrev"
          class="h-11 w-11 md:h-9 md:w-9"
          data-testid="timeline-prev"
          @click="emit('step', -1)"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M15.5 5v14L6 12z" /></svg>
        </LmIconButton>

        <button
          v-if="showPlay"
          type="button"
          data-testid="anim-play"
          :aria-label="playing ? t('timeline.pause') : t('timeline.play')"
          class="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-lm-primary text-lm-on-primary shadow-lm-float md:h-10 md:w-10 [@media(max-height:420px)]:h-10 [@media(max-height:420px)]:w-10"
          @click="emit('toggle')"
        >
          <svg v-if="playing" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
          <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        </button>

        <LmIconButton
          :label="t('timeline.nextVolume')"
          size="float"
          :disabled="!canNext"
          class="h-11 w-11 md:h-9 md:w-9"
          data-testid="timeline-next"
          @click="emit('step', 1)"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8.5 5v14L18 12z" /></svg>
        </LmIconButton>
      </div>

      <!-- En móvil la hora manda el ancho (flex-1) y la fecha va debajo; en
           escritorio las dos caben al lado de la pista y no deben robarle
           sitio, así que el bloque se encoge (`md:flex-none`). -->
      <!-- Es también la puerta al archivo (D65): tocar la fecha para cambiar
           la fecha. El icono de calendario es lo que dice que se puede. -->
      <div class="flex min-w-0 flex-1 md:flex-none">
        <button
          type="button"
          data-testid="archive-open"
          :aria-label="`${t('archive.open')}: ${dateLabel} ${timeLabel} ${zone}`"
          class="flex min-h-lm-touch min-w-0 items-center gap-1.5 rounded-lm-md border border-lm-border bg-lm-surface-muted px-1.5 text-left hover:border-lm-accent md:min-h-10 md:gap-2 md:px-2"
          @click="emit('archive')"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0 text-lm-accent max-[359px]:hidden">
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 2.5V7M16 2.5V7" />
          </svg>
          <!-- La hora y su zona NO se truncan: «23:09 GM…» es peor que no
               decir la zona, que va en el renglón de la fecha. -->
          <span class="min-w-0">
            <span class="block text-lm-time leading-none tabular-nums text-lm-text">{{ timeLabel }}</span>
            <!-- Zona y fecha envuelven en vez de truncar: sin la fecha la hora
                 no dice de qué día es. -->
            <span
              data-testid="timeline-date-mobile"
              class="flex flex-wrap gap-x-1.5 text-lm-caption leading-tight text-lm-text-muted"
            >
              <span class="whitespace-nowrap">
                <!-- a 320 px el icono grande no cabe junto a la hora -->
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true" class="mr-0.5 hidden align-[-1px] text-lm-accent max-[359px]:inline"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 2.5V7M16 2.5V7" /></svg>{{ dateLabel }}
              </span>
              <span class="whitespace-nowrap">{{ zone }}</span>
            </span>
          </span>
        </button>
      </div>

      <div class="flex shrink-0 items-center gap-2 md:order-last">
        <!-- Las dos pastillas abren el mismo menú y en móvil no caben junto a
             la fecha: se queda la de ventana, o la de velocidad si hay un
             intervalo, cuya franja ya dice cuánto abarca. -->
        <LmChip
          :interactive="true"
          data-testid="timeline-menu"
          :class="range && showPlay ? 'max-md:hidden' : ''"
          :label="t('timeline.menu')"
          @click="emit('menu')"
        >
          {{ windowLabel }}
        </LmChip>
        <LmChip
          v-if="showPlay"
          :interactive="true"
          data-testid="timeline-speed"
          :class="range ? '' : 'max-[399px]:hidden'"
          :label="t('timeline.speed')"
          @click="emit('menu')"
        >
          {{ speed }}×
        </LmChip>

        <!-- Escritorio: botón propio. Acá no hay asa que reutilizar. -->
        <LmIconButton
          :label="t('timeline.hide')"
          size="bar"
          data-testid="timeline-hide"
          class="hidden h-9 w-9 md:grid"
          :expanded="true"
          controls="timeline"
          @click="emit('toggle-collapsed')"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </LmIconButton>
      </div>

      <div class="w-full min-w-0 md:w-auto md:flex-1">
        <TimelineStrip
          :times="times"
          :current="current"
          :gaps="gaps"
          :clock="clock"
          :playing="playing"
          :hide-live="hideLive"
          :archive="range !== null"
          @select="emit('select', $event)"
          @step="emit('step', $event)"
        />
      </div>
    </div>

    <!-- Leyenda de móvil: barra y PALABRAS, sin números — es lo que lleva la
         maqueta, y es lo que entiende quien no lee radares. Con `MapLegend`
         entero la hoja se iba a 246 px (29 % de un móvil de 844): su viewBox
         320×46 con `w-full` da 49 px de alto solo de barra. -->
    <div v-if="palette && showPalette" class="mt-1 md:hidden [@media(max-height:420px)]:hidden" data-testid="legend-compact">
      <MapLegendCompact
        :palette="palette"
        :units="units"
        :show-ticks="!withWords"
        class="text-lm-text-muted"
      />
      <p v-if="withWords" class="mt-0.5 flex justify-between px-1 text-lm-caption leading-none text-lm-text-muted">
        <span v-for="w in WORDS" :key="w">{{ t(`map.intensity.${w}`) }}</span>
      </p>
    </div>
  </div>
</template>
