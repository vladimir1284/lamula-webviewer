<script setup lang="ts">
// Franja del intervalo del archivo (D65), pegada a la barra de tiempo mientras
// hay uno activo: qué intervalo es, cuánto de él se está viendo y cómo salir.
//
// Resumen/Detalle solo aparece cuando el intervalo no cabe entero en la barra.
import { computed } from 'vue'
import type { ClockPref } from '../utils/time-display'
import { formatDay, formatHhmm } from '../utils/time-display'
import type { ArchiveRange } from '../utils/timeline/archive'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  range: ArchiveRange
  /** observaciones del intervalo */
  total: number
  /** las que dibuja la barra ahora mismo */
  times: string[]
  detail: boolean
  thinned: boolean
  clock?: ClockPref
  hideLive?: boolean
}>(), { clock: 'utc', hideLive: false })

const emit = defineEmits<{ 'update:detail': [detail: boolean], open: [], exit: [] }>()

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
  if (!props.thinned) return t('archive.bar.all', { n: props.total }, props.total)
  if (!props.detail) return t('archive.bar.count', { shown: props.times.length, total: props.total })
  const [first, last] = [props.times[0], props.times.at(-1)]
  return first && last ? `${formatHhmm(first, props.clock)} – ${formatHhmm(last, props.clock)}` : ''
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
    class="flex items-center justify-between gap-2 md:justify-start md:gap-3"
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
      <span data-testid="range-status" class="block whitespace-nowrap tabular-nums text-lm-text-muted">{{ status }}</span>
    </button>
    <button
      type="button"
      data-testid="range-exit"
      class="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-lm-label font-semibold md:h-9 md:px-3"
      :class="hideLive ? 'border border-lm-border text-lm-text' : 'bg-lm-live-soft text-lm-live'"
      :aria-label="hideLive ? t('archive.exit') : t('archive.exitLive')"
      @click="emit('exit')"
    >
      <span v-if="!hideLive" aria-hidden="true" class="h-1.5 w-1.5 rounded-full bg-lm-live-dot" />
      {{ hideLive ? t('archive.bar.exit') : t('archive.bar.live') }}
    </button>
  </div>
</template>

<style scoped>
/* a 320 px el conmutador, el rótulo y «En vivo» caben justos en una fila */
@media (max-width: 767px) {
  .range-views :deep(button) {
    min-height: 2.5rem;
    padding-inline: 0.5rem;
  }
}
</style>
