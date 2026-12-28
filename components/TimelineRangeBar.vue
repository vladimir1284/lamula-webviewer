<script setup lang="ts">
// Franja del intervalo del archivo (D65), pegada a la barra de tiempo mientras
// hay uno activo: qué intervalo es, cuánto de él se está viendo y cómo salir.
//
// Resumen/Detalle y el navegador solo aparecen cuando el intervalo no cabe
// entero en la barra. La salida es una acción neutra, nunca verde ni «En vivo»:
// así se leía como el estado de lo que hay en pantalla.
import { computed } from 'vue'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { ClockPref } from '../utils/time-display'
import { formatDay, formatHhmm } from '../utils/time-display'
import type { ArchiveRange } from '../utils/timeline/archive'
import { durationParts } from '../utils/timeline/archive'
import TimelineRangeNav from './TimelineRangeNav.vue'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  range: ArchiveRange
  /** todas las observaciones del intervalo */
  all: string[]
  /** las que dibuja la barra ahora mismo */
  times: string[]
  current?: string | null
  detail: boolean
  thinned: boolean
  clock?: ClockPref
  hideLive?: boolean
}>(), { current: null, clock: 'utc', hideLive: false })

const emit = defineEmits<{ 'update:detail': [detail: boolean], open: [], exit: [], move: [target: { start: string, time: string }] }>()

/** En dos trozos: en móvil van uno por renglón y el corte cae donde toca. */
const rangeLabel = computed(() => {
  const day = (iso: string) => formatDay(iso, props.clock, locale.value)
  const { from, to } = props.range
  const [start, end] = [formatHhmm(from, props.clock), formatHhmm(to, props.clock)]
  return day(from) === day(to)
    ? [day(from), `${start} – ${end}`]
    : [`${day(from)} ${start} –`, `${day(to)} ${end}`]
})

const status = computed(() => {
  if (!props.thinned) return t('archive.bar.all', { n: props.all.length }, props.all.length)
  if (!props.detail) return t('archive.bar.count', { shown: props.times.length, total: props.all.length })
  const [first, last] = [props.times[0], props.times.at(-1)]
  return first && last ? `${formatHhmm(first, props.clock)} – ${formatHhmm(last, props.clock)}` : ''
})

/** Cada cuánto hay una observación en la barra: es lo que distingue las dos
 *  vistas. Mediana, para que un hueco de ingesta no la falsee. */
const every = computed(() => {
  const ms = props.times.map(naiveUtcToEpochMs)
  const steps = ms.slice(1).map((v, i) => v - ms[i]!).sort((a, b) => a - b)
  if (!props.thinned || steps.length === 0) return ''
  const { unit, n } = durationParts(steps[Math.floor(steps.length / 2)]!)
  return t('archive.bar.every', { every: t(unit === 'minutes' ? 'archive.minutes' : 'archive.hoursDuration', { n }) })
})

const views = computed(() => [
  { value: 'overview', label: t('archive.bar.overview') },
  { value: 'detail', label: t('archive.bar.detail') },
])
</script>

<template>
  <div
    role="group"
    :aria-label="t('archive.bar.label')"
    data-testid="range-bar"
    class="flex flex-wrap items-center justify-between gap-x-2 sm:flex-nowrap md:justify-start md:gap-3"
  >
    <LmSegmented
      v-if="thinned"
      :model-value="detail ? 'detail' : 'overview'"
      :options="views"
      :label="t('archive.bar.view')"
      testid-prefix="range-view"
      class="range-views shrink-0"
      @update:model-value="emit('update:detail', $event === 'detail')"
    />
    <button
      type="button"
      data-testid="range-label"
      class="min-h-lm-touch min-w-0 flex-1 text-left text-lm-caption leading-tight md:flex md:min-h-9 md:flex-none md:items-center md:gap-2 md:text-lm-label"
      @click="emit('open')"
    >
      <span class="font-semibold tabular-nums text-lm-text md:flex md:gap-1">
        <span v-for="part in rangeLabel" :key="part" class="block whitespace-nowrap">{{ part }}</span>
      </span>
      <span class="block whitespace-nowrap tabular-nums text-lm-text-muted">
        <span data-testid="range-status">{{ status }}</span>
        <span v-if="every" data-testid="range-every" class="md:max-lg:hidden" :class="detail ? 'max-md:hidden' : 'max-[389px]:hidden'"> · {{ every }}</span>
      </span>
    </button>
    <!-- fila propia en móvil; desde `sm:` (móvil girado) cabe en la misma -->
    <TimelineRangeNav
      v-if="thinned"
      :times="all"
      :shown="times"
      :current="current"
      :detail="detail"
      :clock="clock"
      class="order-last w-full sm:order-none sm:w-auto sm:min-w-32 sm:flex-1 md:w-64 md:flex-initial"
      @move="emit('move', $event)"
    />
    <button
      type="button"
      data-testid="range-exit"
      class="inline-flex h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-lm-border px-2 text-lm-label font-semibold text-lm-text md:h-9 md:px-3"
      :aria-label="hideLive ? t('archive.exit') : t('archive.bar.exitLive')"
      @click="emit('exit')"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      {{ t('archive.bar.exit') }}
    </button>
  </div>
</template>

<style scoped>
/* a 320 px el conmutador, el rótulo y «Quitar» caben justos en una fila */
@media (max-width: 767px) {
  .range-views :deep(button) {
    min-height: 2.5rem;
    padding-inline: 0.5rem;
  }
}
</style>
