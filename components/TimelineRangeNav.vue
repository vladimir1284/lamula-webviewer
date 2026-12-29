<script setup lang="ts">
// Navegador del intervalo del archivo (D65): el intervalo ENTERO a lo ancho, y
// encima el tramo que la barra de tiempo está mostrando. Responde a «dónde
// estoy dentro de lo que elegí» y deja moverse sin ir de una en una.
//
//   Detalle  el recuadro es el tramo de la barra; se arrastra o se toca otro
//            punto para llevarlo allí
//   Resumen  la barra ya abarca todo: se dibujan las muestras, y tocar un
//            punto entra en Detalle ahí
//
// El movimiento se confirma AL SOLTAR: cada observación es un ráster de más de
// un mega, y arrastrar de un extremo a otro pediría decenas que nadie mira.
// Mientras tanto la burbuja dice qué tramo quedaría.
import { computed, ref } from 'vue'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { ClockPref } from '../utils/time-display'
import { formatDay, formatHhmm } from '../utils/time-display'
import { MAX_BAR_FRAMES, nearestTime } from '../utils/timeline/archive'
import { computeGaps } from '../utils/timeline/gaps'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  /** todas las observaciones del intervalo, ascendentes */
  times: string[]
  /** las que dibuja la barra ahora mismo */
  shown: string[]
  current: string | null
  detail: boolean
  clock?: ClockPref
}>(), { clock: 'utc' })

const emit = defineEmits<{
  /** `start` es la primera observación del tramo; `time`, la que se verá */
  move: [target: { start: string, time: string }]
}>()

const HALF = Math.floor(MAX_BAR_FRAMES / 2)
const lastStart = computed(() => Math.max(props.times.length - MAX_BAR_FRAMES, 0))
const clampStart = (i: number) => Math.min(Math.max(i, 0), lastStart.value)

const bounds = computed(() => {
  const start = naiveUtcToEpochMs(props.times[0]!)
  return { start, span: Math.max(naiveUtcToEpochMs(props.times.at(-1)!) - start, 1) }
})
const pct = (iso: string) => ((naiveUtcToEpochMs(iso) - bounds.value.start) / bounds.value.span) * 100

const shownStart = computed(() => Math.max(props.times.indexOf(props.shown[0] ?? ''), 0))
/** Primera observación del tramo mientras se arrastra; null = en reposo. */
const dragStart = ref<number | null>(null)

const frame = computed(() => {
  if (!props.detail && dragStart.value === null) return [props.times[0]!, props.times.at(-1)!] as const
  const start = dragStart.value ?? shownStart.value
  return [props.times[start]!, props.times[Math.min(start + MAX_BAR_FRAMES, props.times.length) - 1]!] as const
})
const frameStyle = computed(() => {
  const [from, to] = frame.value.map(pct) as [number, number]
  // un tramo de 2 h en 72 h mediría 8 px: mínimo visible, sin salirse
  return { left: `min(${from}%, calc(100% - 14px))`, width: `max(${to - from}%, 14px)` }
})
const frameLabel = computed(() => {
  const [from, to] = frame.value
  return `${formatDay(from, props.clock, locale.value)} ${formatHhmm(from, props.clock)} – ${formatHhmm(to, props.clock)}`
})
/** La burbuja no se sale por los lados. */
const bubbleStyle = computed(() => {
  const mid = (pct(frame.value[0]) + pct(frame.value[1])) / 2
  return { left: `${mid}%`, transform: `translateX(-${mid}%)` }
})

const gaps = computed(() => computeGaps(props.times).map(g => ({
  key: g.after, left: `${pct(g.after)}%`, width: `${pct(g.before) - pct(g.after)}%`,
})))

function commit(start: number, time?: string) {
  if (props.detail && start === shownStart.value) return
  // la observación conserva su sitio dentro del tramo: el tirador no salta
  const offset = props.current === null ? 0 : Math.max(props.times.indexOf(props.current) - shownStart.value, 0)
  emit('move', {
    start: props.times[start]!,
    time: time ?? props.times[Math.min(start + (props.detail ? offset : 0), props.times.length - 1)]!,
  })
}

// ── Puntero ──────────────────────────────────────────────────────────────
const track = ref<HTMLElement | null>(null)
let grab = 0
let target = ''

function pointerMs(clientX: number): number {
  const rect = track.value!.getBoundingClientRect()
  const ratio = rect.width > 0 ? Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1) : 0
  return bounds.value.start + ratio * bounds.value.span
}

function onPointerDown(event: PointerEvent) {
  const ms = pointerMs(event.clientX)
  const [from, to] = frame.value.map(naiveUtcToEpochMs) as [number, number]
  // agarrado por el recuadro se mueve con el dedo; fuera, salta allí
  grab = props.detail && ms >= from && ms <= to
    ? ms - naiveUtcToEpochMs(props.times[Math.min(shownStart.value + HALF, props.times.length - 1)]!)
    : 0
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  dragStart.value = shownStart.value
  onPointerMove(event)
}

function onPointerMove(event: PointerEvent) {
  if (dragStart.value === null) return
  const iso = new Date(pointerMs(event.clientX) - grab).toISOString().slice(0, 19)
  target = nearestTime(props.times, iso)!
  dragStart.value = clampStart(props.times.indexOf(target) - HALF)
}

function onPointerUp() {
  if (dragStart.value === null) return
  const start = dragStart.value
  dragStart.value = null
  commit(start, props.detail ? undefined : target)
}

// ── Teclado: flechas, un cuarto de tramo; RePág/AvPág, el tramo entero ────
const KEYS: Record<string, number> = {
  ArrowLeft: -MAX_BAR_FRAMES / 4,
  ArrowDown: -MAX_BAR_FRAMES / 4,
  ArrowRight: MAX_BAR_FRAMES / 4,
  ArrowUp: MAX_BAR_FRAMES / 4,
  PageDown: -MAX_BAR_FRAMES,
  PageUp: MAX_BAR_FRAMES,
  Home: -Infinity,
  End: Infinity,
}
function onKeydown(event: KeyboardEvent) {
  const delta = KEYS[event.key]
  if (delta === undefined) return
  event.preventDefault()
  event.stopPropagation()
  const from = props.detail ? shownStart.value : props.times.indexOf(props.current ?? '') - HALF
  commit(clampStart(from + delta))
}
</script>

<template>
  <div
    data-testid="range-nav"
    role="slider"
    tabindex="0"
    :aria-label="t('archive.bar.nav')"
    :aria-valuemin="0"
    :aria-valuemax="lastStart"
    :aria-valuenow="detail ? shownStart : 0"
    :aria-valuetext="frameLabel"
    class="relative h-8 cursor-pointer touch-none select-none rounded-lm-sm px-1"
    @keydown="onKeydown"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="dragStart = null"
  >
    <div ref="track" class="relative h-full">
      <div class="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-lm-border" />
      <div
        v-for="gap in gaps"
        :key="gap.key"
        data-testid="range-nav-gap"
        class="absolute top-1/2 h-2 -translate-y-1/2 bg-[repeating-linear-gradient(45deg,rgb(var(--lm-late-dot))_0_3px,transparent_3px_6px)]"
        :style="{ left: gap.left, width: gap.width }"
      />
      <div
        data-testid="range-nav-frame"
        class="absolute top-1/2 h-5 -translate-y-1/2 rounded-lm-sm border-2 border-lm-accent bg-lm-accent/20"
        :class="detail ? 'cursor-grab active:cursor-grabbing' : ''"
        :style="frameStyle"
      />
      <template v-if="!detail && dragStart === null">
        <span
          v-for="time in shown"
          :key="time"
          class="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-lm-accent"
          :style="{ left: `${pct(time)}%` }"
        />
      </template>
      <span
        v-if="current && !detail && dragStart === null"
        data-testid="range-nav-current"
        class="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-lm-surface bg-lm-accent"
        :style="{ left: `${pct(current)}%` }"
      />
      <span
        v-if="dragStart !== null"
        data-testid="range-nav-bubble"
        class="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lm-sm bg-lm-inverse px-2 py-1 text-lm-label tabular-nums text-lm-on-inverse"
        :style="bubbleStyle"
      >{{ frameLabel }}</span>
    </div>
  </div>
</template>
