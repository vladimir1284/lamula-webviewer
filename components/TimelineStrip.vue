<script setup lang="ts">
// Barra de tiempo (D62). SOLO la pista: los controles de reproducción, la
// hora y la leyenda viven en `TimeSheet.vue`, que es quien la envuelve.
//
// El rediseño cambia la presentación, no la mecánica: la escala única `at()`
// de D58, la conversión puntero→tiempo, el throttle del scrub y el teclado
// del slider son los de siempre. Lo que se va son las marcas y la fila de
// etiquetas medidas de D55: la pista nueva es una línea de 4 px con los dos
// extremos rotulados y una burbuja que sigue al tirador mientras se arrastra
// o se reproduce. El objetivo táctil sigue midiendo 44 px de alto aunque la
// línea mida 4.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { ClockPref } from '../utils/time-display'
import { formatFull, formatHhmm } from '../utils/time-display'
import type { Gap } from '../utils/timeline/gaps'
import { pickTimeMarks } from '../utils/timeline/marks'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  times: string[]
  current: string | null
  gaps: Gap[]
  clock?: ClockPref
  /** la burbuja con la hora se queda fija mientras se reproduce */
  playing?: boolean
  /** oculta «Ir a ahora» (instancia de casos: datos históricos fijos) */
  hideLive?: boolean
  /** ventana de un intervalo del archivo (D65): su final no es «ahora» */
  archive?: boolean
}>(), { clock: 'utc', playing: false, hideLive: false, archive: false })

const emit = defineEmits<{
  select: [iso: string]
  step: [dir: 1 | -1]
}>()

const range = computed(() => {
  const first = props.times[0]
  const last = props.times.at(-1)
  if (!first || !last) return null
  const start = naiveUtcToEpochMs(first)
  const end = naiveUtcToEpochMs(last)
  return { start, end: end === start ? start + 1 : end }
})

function pct(iso: string): number {
  if (!range.value) return 0
  const { start, end } = range.value
  return ((naiveUtcToEpochMs(iso) - start) / (end - start)) * 100
}

// Escala de la pista (D58): el rango de tiempo ocupa el ancho MENOS un margen
// a cada lado, para que el tirador no quede montado sobre los extremos. TODO
// lo que se posiciona por tiempo —tirador, tramo recorrido, objetivos de
// click, huecos, burbuja— y la conversión puntero→tiempo usan esta misma
// escala; si una sola pieza usa el `%` crudo, en los extremos se desalinea.
const TRACK_INSET_PX = 12

function at(p: number): string {
  return `calc(${TRACK_INSET_PX}px + (100% - ${2 * TRACK_INSET_PX}px) * ${p / 100})`
}

function span(p: number): string {
  return `calc((100% - ${2 * TRACK_INSET_PX}px) * ${p / 100})`
}

const gapBands = computed(() =>
  props.gaps.map(g => ({
    left: pct(g.after),
    width: pct(g.before) - pct(g.after),
    key: `${g.after}-${g.before}`,
  })),
)

// ── Drag-scrub del tirador ────────────────────────────────────────────────
// `scrubIso` es puramente visual (el tirador sigue al puntero en cada
// pointermove); el `select` real hacia el padre se throttlea a ~10/s para no
// saturar SELECT_TIME ni el render del mapa. El valor final del arrastre
// SIEMPRE se emite en pointerup, aunque el throttle lo hubiera saltado.
const trackEl = ref<HTMLElement | null>(null)
const trackWidth = ref(0)
const startEl = ref<HTMLElement | null>(null)
const endEl = ref<HTMLElement | null>(null)
const startWidth = ref(0)
const endWidth = ref(0)
let observer: ResizeObserver | null = null

function measure() {
  const track = trackEl.value
  if (!track) return
  trackWidth.value = track.getBoundingClientRect().width
  startWidth.value = startEl.value?.getBoundingClientRect().width ?? 0
  endWidth.value = endEl.value?.getBoundingClientRect().width ?? 0
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => measure())
  if (trackEl.value) observer.observe(trackEl.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

const dragging = ref(false)
const scrubIso = ref<string | null>(null)
const EMIT_THROTTLE_MS = 100
const TOOLTIP_HOLD_MS = 3000

let lastEmitAt = 0
let tooltipHideTimer: ReturnType<typeof setTimeout> | null = null
const tooltipHeld = ref(false)

const displayIso = computed(() => scrubIso.value ?? props.current)
const handlePct = computed(() => displayIso.value ? pct(displayIso.value) : 0)
const displayIndex = computed(() => displayIso.value ? props.times.indexOf(displayIso.value) : -1)

/** La burbuja se ve mientras se arrastra, justo después de soltar, y durante
    toda la reproducción: es ahí cuando la hora cambia sin que nadie la mire. */
const bubbleVisible = computed(() =>
  !!displayIso.value && (dragging.value || tooltipHeld.value || props.playing),
)

// Media anchura de la burbuja ('08:50' ≈ 26 px, con holgura para formatos
// largos). Se ancla al borde en los extremos para no salirse del track.
const BUBBLE_HALF_PX = 32

const handleX = computed(() =>
  TRACK_INSET_PX + (handlePct.value / 100) * Math.max(trackWidth.value - 2 * TRACK_INSET_PX, 0))

const bubbleEdge = computed<'start' | 'mid' | 'end'>(() => {
  const w = trackWidth.value
  if (w <= 0) return 'mid'
  if (handleX.value < BUBBLE_HALF_PX) return 'start'
  if (handleX.value > w - BUBBLE_HALF_PX) return 'end'
  return 'mid'
})

const bubbleStyle = computed(() => {
  if (bubbleEdge.value === 'start') return { left: '0px' }
  if (bubbleEdge.value === 'end') return { right: '0px' }
  return { left: at(handlePct.value) }
})

// Teclado del slider (D54). `role="slider"` promete flechas y Home/End; al
// declararlas acá y cortar la propagación, la tecla es de quien tiene el foco
// y el mapa (también focusable) puede panear con flechas sin saltar de frame.
function onSliderKeydown(event: KeyboardEvent) {
  const first = props.times[0]
  const last = props.times.at(-1)
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      emit('step', -1)
      break
    case 'ArrowRight':
    case 'ArrowUp':
      emit('step', 1)
      break
    case 'Home':
      if (first) emit('select', first)
      break
    case 'End':
      if (last) emit('select', last)
      break
    default:
      return
  }
  event.preventDefault()
  event.stopPropagation()
}

function nearestTime(clientX: number): string | null {
  if (!trackEl.value || props.times.length === 0 || !range.value) return null
  const rect = trackEl.value.getBoundingClientRect()
  const usable = rect.width - 2 * TRACK_INSET_PX
  const ratio = usable > 0
    ? Math.min(Math.max((clientX - rect.left - TRACK_INSET_PX) / usable, 0), 1)
    : 0
  const targetMs = range.value.start + ratio * (range.value.end - range.value.start)
  let best = props.times[0]
  let bestDiff = Infinity
  for (const time of props.times) {
    const diff = Math.abs(naiveUtcToEpochMs(time) - targetMs)
    if (diff < bestDiff) {
      bestDiff = diff
      best = time
    }
  }
  return best
}

function onPointerDown(event: PointerEvent) {
  if (props.times.length === 0) return
  if (tooltipHideTimer) {
    clearTimeout(tooltipHideTimer)
    tooltipHideTimer = null
  }
  tooltipHeld.value = false
  dragging.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  onPointerMove(event)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  const iso = nearestTime(event.clientX)
  if (!iso) return
  scrubIso.value = iso
  const now = performance.now()
  if (now - lastEmitAt >= EMIT_THROTTLE_MS) {
    lastEmitAt = now
    emit('select', iso)
  }
}

function onPointerUp() {
  if (!dragging.value) return
  dragging.value = false
  if (scrubIso.value) emit('select', scrubIso.value)
  tooltipHeld.value = true
  tooltipHideTimer = setTimeout(() => {
    tooltipHeld.value = false
    scrubIso.value = null
    tooltipHideTimer = null
  }, TOOLTIP_HOLD_MS)
}

// ── Extremos y «Ir a ahora» ───────────────────────────────────────────────
const lastTime = computed(() => props.times.at(-1) ?? null)
const startLabel = computed(() => props.times[0] ? formatHhmm(props.times[0], props.clock) : '')
const endLabel = computed(() => lastTime.value ? formatHhmm(lastTime.value, props.clock) : '')
const atLast = computed(() => !!props.current && props.current === lastTime.value)

/** Horas intermedias: tantas como quepan entre los rótulos de los extremos. */
const marks = computed(() => {
  if (!range.value) return []
  const { start, end } = range.value
  return pickTimeMarks({
    startMs: start,
    endMs: end,
    widthPx: trackWidth.value,
    insetPx: TRACK_INSET_PX,
    leftPx: TRACK_INSET_PX + startWidth.value,
    rightPx: TRACK_INSET_PX + endWidth.value,
    offsetMs: props.clock === 'utc' ? 0 : -new Date(start).getTimezoneOffset() * 60_000,
  }).map((ms) => {
    const iso = new Date(ms).toISOString().slice(0, 19)
    return { iso, left: at(pct(iso)), label: formatHhmm(iso, props.clock) }
  })
})

// El rótulo derecho cambia de ancho («Ahora» / «Ir a ahora», idioma) sin que
// cambie el de la pista, así que el ResizeObserver no se entera.
watch([atLast, locale, startLabel, endLabel, () => props.archive], async () => {
  await nextTick()
  measure()
})
</script>

<template>
  <div class="flex flex-col gap-0.5 md:gap-1">
    <div
      ref="trackEl"
      data-testid="timeline-slider"
      class="relative h-11 touch-none select-none md:h-8"
      role="slider"
      tabindex="0"
      :aria-label="t('timeline.sliderAriaLabel')"
      :aria-valuemin="0"
      :aria-valuemax="Math.max(times.length - 1, 0)"
      :aria-valuenow="displayIndex >= 0 ? displayIndex : undefined"
      :aria-valuetext="displayIso ? formatFull(displayIso, clock) : undefined"
      @keydown="onSliderKeydown"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <!-- pista: 4 px de línea dentro de un objetivo táctil de 44 -->
      <div class="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-lm-border" :style="{ left: `${TRACK_INSET_PX}px`, right: `${TRACK_INSET_PX}px` }" />
      <div
        class="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-lm-accent"
        :style="{ left: `${TRACK_INSET_PX}px`, width: span(handlePct) }"
      />

      <!-- huecos de ingesta: el dato que falta se ve, no se disimula -->
      <div
        v-for="band in gapBands"
        :key="band.key"
        data-testid="timeline-gap"
        class="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 bg-[repeating-linear-gradient(45deg,rgb(var(--lm-late-dot))_0_3px,transparent_3px_6px)]"
        :style="{ left: at(band.left), width: span(band.width) }"
      />

      <!-- rayita de cada hora intermedia, encima de su etiqueta -->
      <span
        v-for="mark in marks"
        :key="mark.iso"
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 mt-1 hidden h-1.5 w-px bg-lm-icon-subtle md:block"
        :style="{ left: mark.left }"
      />

      <!-- objetivos de click invisibles, uno por vol_time -->
      <button
        v-for="time in times"
        :key="time"
        type="button"
        data-testid="timeline-tick"
        :data-time="time"
        :aria-current="time === current"
        class="absolute top-1/2 h-11 w-4 -translate-x-1/2 -translate-y-1/2 opacity-0 md:h-8"
        :style="{ left: at(pct(time)) }"
        :aria-label="formatFull(time, clock)"
        @click.stop="emit('select', time)"
      />

      <div
        v-if="displayIso"
        data-testid="timeline-handle"
        class="pointer-events-none absolute top-1/2 grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-lm-border bg-lm-surface shadow-lm-float md:h-5 md:w-5"
        :style="{ left: at(handlePct) }"
      >
        <span class="h-2 w-2 rounded-full bg-lm-accent" />
      </div>

      <!-- «Ir a ahora» de móvil: FLOTA sobre el extremo derecho de la pista
           en vez de ocupar una fila propia. La hoja de móvil tiene 44 px de
           pista y 44 de reproducción; una fila más eran 20 px de los 178 que
           medía, y en la fila de controles no cabía sin partirla en tres. -->
      <button
        v-if="!hideLive && !archive && lastTime && !atLast"
        type="button"
        data-testid="timeline-go-now-mobile"
        class="absolute right-0 top-1/2 z-10 inline-flex h-6 -translate-y-1/2 items-center gap-1 rounded-full bg-lm-live-soft px-2 text-[10px] font-semibold text-lm-live shadow-lm-float md:hidden"
        @click.stop="emit('select', lastTime)"
      >
        <span aria-hidden="true" class="h-1.5 w-1.5 rounded-full bg-lm-live-dot" />
        {{ t('timeline.goToNow') }}
      </button>

      <div
        v-if="bubbleVisible && displayIso"
        data-testid="timeline-tooltip"
        class="pointer-events-none absolute bottom-full mb-1 whitespace-nowrap rounded-lm-sm bg-lm-inverse px-2 py-1 text-lm-label tabular-nums text-lm-on-inverse"
        :class="bubbleEdge === 'mid' ? '-translate-x-1/2' : ''"
        :style="bubbleStyle"
      >
        {{ formatHhmm(displayIso, clock) }}
      </div>
    </div>

    <!-- Extremos: hora de inicio a la izquierda, y a la derecha «Ahora» o,
         si la vista se quedó atrás, el acceso para volver al último barrido.
         Solo en `md:`: en móvil esta fila costaba 20 px de los 174 de la
         hoja, y lo que dice ya está arriba — la hora grande es el barrido
         mostrado y «Ir a ahora» vive en la fila de controles. -->
    <div class="relative hidden items-center justify-between px-3 text-lm-caption leading-none text-lm-text-muted md:flex">
      <span ref="startEl" class="tabular-nums">{{ startLabel }}</span>
      <span
        v-for="mark in marks"
        :key="mark.iso"
        data-testid="timeline-mark"
        class="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 tabular-nums"
        :style="{ left: mark.left }"
      >{{ mark.label }}</span>
      <span ref="endEl" class="inline-flex">
      <span v-if="archive" data-testid="timeline-end" class="tabular-nums">{{ endLabel }}</span>
      <button
        v-else-if="!hideLive && lastTime && !atLast"
        type="button"
        data-testid="timeline-go-now"
        class="inline-flex h-5 items-center gap-1 rounded-full bg-lm-live-soft px-2 text-[10px] font-semibold text-lm-live md:px-2.5 md:text-lm-caption"
        @click="emit('select', lastTime)"
      >
        <span aria-hidden="true" class="h-1.5 w-1.5 rounded-full bg-lm-live-dot" />
        {{ t('timeline.goToNow') }}
      </button>
      <span v-else class="font-semibold text-lm-accent">{{ t('timeline.now') }}</span>
      </span>
    </div>
  </div>
</template>
