<script setup lang="ts">
// Selector de intervalo del archivo (D65): qué fechas y horas hay guardadas y
// cuáles interesan, con el gesto de un viaje de ida y vuelta — un toque para
// el inicio, otro para el fin.
//
// Rejilla de días por horas y no calendario mensual: el archivo dura unos tres
// días, así que un mes sería una hoja casi entera deshabilitada.
//
// UN solo árbol para los dos tamaños. En `lg:` cada día es una fila de 24
// horas; por debajo se ve un día a la vez, con pestañas, y sus horas envuelven.
//
// Las horas van en la misma preferencia de reloj que la barra de tiempo y con
// sus mismos formateadores: el mismo barrido se lee igual en los dos sitios.
import { computed, nextTick, ref, watch } from 'vue'
import { useActor } from '@xstate/vue'
import { fromPromise } from 'xstate'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { RangeEnd } from '../machines/archive-picker'
import { archivePickerMachine, canNudge } from '../machines/archive-picker'
import type { ClockPref } from '../utils/time-display'
import { formatDay, formatHhmm, zoneLabel } from '../utils/time-display'
import type { ArchiveHour, ArchiveRange } from '../utils/timeline/archive'
import { durationParts, groupArchive, summarizeRange } from '../utils/timeline/archive'

const { t, locale } = useI18n()

const props = withDefaults(defineProps<{
  /** instantes disponibles, ascendentes; se pide en cada apertura */
  load: () => Promise<string[]>
  /** intervalo que ya se está viendo */
  range?: ArchiveRange | null
  clock?: ClockPref
  /** instancia de casos: datos históricos, no hay directo al que volver */
  hideLive?: boolean
}>(), { range: null, clock: 'utc', hideLive: false })

const emit = defineEmits<{ apply: [range: ArchiveRange], exit: [] }>()

const { snapshot, send } = useActor(archivePickerMachine.provide({
  actors: { loadTimes: fromPromise(() => props.load()) },
}))
const ctx = computed(() => snapshot.value.context)
const picking = computed(() => snapshot.value.matches('picking'))

const dialog = ref<HTMLDialogElement>()
const body = ref<HTMLElement>()

defineExpose({
  open: () => {
    send({ type: 'OPEN', range: props.range })
    dialog.value?.showModal()
  },
})

function close() {
  dialog.value?.close()
}

const days = computed(() => groupArchive(ctx.value.times, props.clock))
const cells = computed(() => days.value.flatMap(d => d.hours.map(h => ({ ...h, day: d.key }))))

const dayLabel = (iso: string) => formatDay(iso, props.clock, locale.value)
/** `key` ya es una fecha local: se formatea en UTC para que no vuelva a moverse */
const keyLabel = (key: string, long = false) => new Intl.DateTimeFormat(locale.value, {
  weekday: long ? 'long' : 'short',
  day: 'numeric',
  month: long ? 'long' : 'short',
  timeZone: 'UTC',
}).format(Date.parse(`${key}T00:00:00Z`))

const coverage = computed(() => {
  const first = ctx.value.times[0]
  const last = ctx.value.times.at(-1)
  if (!first || !last) return ''
  const at = (iso: string) => `${dayLabel(iso)} ${formatHhmm(iso, props.clock)}`
  // guion sin corte: a 320 px «GMT-4» se partía en dos renglones
  return t('archive.coverage', { from: at(first), to: at(last), zone: zoneLabel(last, props.clock).replace('-', '\u2011') })
})

// ── Día visible por debajo de `lg` ───────────────────────────────────────
const dayKey = ref('')
const dayOfIso = (iso: string) => cells.value.find(c => c.first !== null && iso >= c.first && iso <= c.last!)?.day

watch(picking, async (now) => {
  if (!now) return
  // abre donde está lo elegido; sin nada elegido, en lo más reciente
  dayKey.value = (ctx.value.from && dayOfIso(ctx.value.from)) || days.value.at(-1)?.key || ''
  await nextTick()
  const target = body.value?.querySelector<HTMLElement>('[data-hour][tabindex="0"]')
  target?.focus()
})
watch(() => props.clock, () => {
  if (picking.value) dayKey.value = days.value.at(-1)?.key ?? ''
})

// ── Estado visual de cada hora ───────────────────────────────────────────
const hovered = ref<string | null>(null)

/** Tramo que se pinta: el elegido, o el que quedaría al tocar la hora de encima. */
const painted = computed<{ from: string, to: string } | null>(() => {
  const { from, to, active } = ctx.value
  if (from === null) return null
  if (to !== null) return { from, to }
  if (active === 'to' && hovered.value !== null && hovered.value >= from) return { from, to: hovered.value }
  return { from, to: from }
})
const holds = (h: ArchiveHour, iso: string | null) =>
  iso !== null && h.first !== null && iso >= h.first && iso <= h.last!
const inRange = (h: ArchiveHour) =>
  painted.value !== null && h.first !== null && h.last! >= painted.value.from && h.first <= painted.value.to

function hourClass(h: ArchiveHour): string {
  if (h.first === null) return 'text-lm-text-muted opacity-50'
  if (holds(h, ctx.value.from) || holds(h, ctx.value.to)) return 'bg-lm-accent font-bold text-lm-on-accent'
  if (inRange(h)) return 'border border-lm-accent bg-lm-accent-soft font-semibold text-lm-text'
  return 'border border-lm-border bg-lm-surface-muted text-lm-text hover:border-lm-accent'
}

function hourLabel(day: string, h: ArchiveHour): string {
  const hour = t('archive.hour', { day: keyLabel(day, true), hour: String(h.hour).padStart(2, '0') })
  if (h.first === null) return `${hour}, ${t('archive.hourNone')}`
  const parts = [hour, t('archive.hourCount', { n: h.count }, h.count)]
  if (h.partial) parts.push(t('archive.hourPartial'))
  if (holds(h, ctx.value.from)) parts.push(t('archive.from'))
  if (holds(h, ctx.value.to)) parts.push(t('archive.to'))
  return parts.join(', ')
}

function pick(h: ArchiveHour) {
  if (h.first !== null) send({ type: 'PICK', first: h.first, last: h.last! })
}

// ── Teclado ──────────────────────────────────────────────────────────────
// Una sola parada de tabulación para toda la rejilla; dentro, flechas. El
// destino se busca por GEOMETRÍA y no por índice: cuántas horas hay por fila
// depende del ancho.
const tabStop = computed(() => {
  const visible = cells.value.filter(c => c.first !== null)
  const inDay = visible.filter(c => c.day === dayKey.value)
  const chosen = visible.find(c => holds(c, ctx.value.active === 'to' ? ctx.value.from : ctx.value.to ?? ctx.value.from))
  const stop = chosen?.day === dayKey.value ? chosen : inDay.at(-1) ?? visible.at(-1)
  return stop ? `${stop.day}-${stop.hour}` : ''
})

const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
function onGridKeydown(event: KeyboardEvent) {
  if (!ARROWS.has(event.key)) return
  const from = event.target as HTMLElement
  if (!from.matches('[data-hour]')) return
  event.preventDefault()
  const all = [...(body.value?.querySelectorAll<HTMLButtonElement>('[data-hour]:not(:disabled)') ?? [])]
    .filter(el => el.offsetParent !== null)
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    all[all.indexOf(from as HTMLButtonElement) + (event.key === 'ArrowRight' ? 1 : -1)]?.focus()
    return
  }
  const here = from.getBoundingClientRect()
  const down = event.key === 'ArrowDown'
  const score = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    return Math.abs(r.top - here.top) * 1000 + Math.abs(r.left - here.left)
  }
  all
    .filter((el) => {
      const top = el.getBoundingClientRect().top
      return down ? top > here.top + 1 : top < here.top - 1
    })
    .sort((a, b) => score(a) - score(b))[0]?.focus()
}

// ── Casillas, atajos y pie ───────────────────────────────────────────────
const ENDS: RangeEnd[] = ['from', 'to']
function editEnd(end: RangeEnd) {
  send({ type: 'EDIT', end })
  const iso = ctx.value[end] ?? ctx.value.from
  const day = iso && dayOfIso(iso)
  if (day) dayKey.value = day
}

const PRESETS = [1, 3, 6, 24, null] as const
function preset(hours: number | null) {
  send({ type: 'PRESET', hours })
  const day = ctx.value.from && dayOfIso(ctx.value.from)
  if (day) dayKey.value = day
}

const hint = computed(() =>
  ctx.value.active === 'from' ? t('archive.pickFrom') : ctx.value.active === 'to' ? t('archive.pickTo') : t('archive.pickDone'))

function duration(ms: number): string {
  const { unit, n } = durationParts(ms)
  return t(unit === 'minutes' ? 'archive.minutes' : 'archive.hoursDuration', { n })
}

const chosen = computed<ArchiveRange | null>(() =>
  ctx.value.from !== null && ctx.value.to !== null ? { from: ctx.value.from, to: ctx.value.to } : null)

const summary = computed(() => {
  if (!chosen.value) return null
  const s = summarizeRange(ctx.value.times, chosen.value)
  return {
    main: t('archive.summary', { duration: duration(s.durationMs), n: s.count }, s.count),
    shown: s.shown === s.count
      ? t('archive.shownAll')
      : t('archive.shownSome', { shown: s.shown, every: duration(s.durationMs / (s.shown - 1)) }),
    gaps: s.gaps > 0 ? t('archive.gaps', { n: s.gaps }, s.gaps) : '',
  }
})

function apply() {
  if (!chosen.value) return
  emit('apply', chosen.value)
  close()
}
function exit() {
  emit('exit')
  close()
}

// Clic en el velo: un <dialog> modal lo reporta sobre sí mismo.
function onDialogClick(event: MouseEvent) {
  if (event.target === dialog.value) close()
}

/** Exacto para el inspector y los tests; lo visible va en la hora del usuario. */
const epoch = (iso: string | null) => iso === null ? undefined : naiveUtcToEpochMs(iso)
</script>

<template>
  <!-- `keydown.stop`: la página escucha flechas y espacio en `window` para
       moverse por la barra de tiempo y reproducir. Escape lo gestiona el
       propio <dialog>, no depende de la propagación. -->
  <dialog
    ref="dialog"
    data-testid="archive-dialog"
    aria-labelledby="archive-title"
    class="m-0 h-dvh max-h-none w-screen max-w-none bg-lm-surface p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)] sm:m-auto sm:h-fit sm:max-h-[calc(100dvh-1.5rem)] sm:w-[min(60rem,calc(100vw-1.5rem))] sm:rounded-lm-panel sm:border sm:border-lm-border"
    @click="onDialogClick"
    @close="send({ type: 'CLOSE' })"
    @keydown.stop
  >
    <div class="flex h-full flex-col sm:max-h-[calc(100dvh-1.75rem)]">
      <div class="flex shrink-0 items-center justify-between gap-3 border-b border-lm-border py-1 pl-4 pr-2">
        <div class="min-w-0">
          <h2 id="archive-title" class="text-lm-body font-bold md:text-lm-title">{{ t('archive.title') }}</h2>
          <p v-if="coverage" data-testid="archive-coverage" class="text-lm-label text-lm-text-muted">{{ coverage }}</p>
        </div>
        <LmIconButton :label="t('common.close')" size="sheet" data-testid="archive-close" class="shrink-0" @click="close">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </LmIconButton>
      </div>

      <div ref="body" class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 md:px-5">
        <p v-if="snapshot.matches('loading')" role="status" data-testid="archive-loading" class="py-16 text-center text-lm-body-sm text-lm-text-muted">
          {{ t('archive.loading') }}
        </p>
        <div v-else-if="snapshot.matches('error')" role="alert" data-testid="archive-error" class="space-y-3 rounded-lm-md bg-lm-late-soft p-4 text-lm-body-sm text-lm-late">
          <p>{{ t('archive.error', { detail: ctx.error }) }}</p>
          <button type="button" class="min-h-lm-touch rounded-lm-md border border-lm-late-border px-4 font-semibold" @click="send({ type: 'RETRY' })">
            {{ t('archive.retry') }}
          </button>
        </div>
        <p v-else-if="snapshot.matches('empty')" role="status" data-testid="archive-empty" class="py-16 text-center text-lm-body-sm text-lm-text-muted">
          {{ t('archive.empty') }}
        </p>

        <div v-else-if="picking" class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <div
              v-for="end in ENDS"
              :key="end"
              class="flex items-stretch overflow-hidden rounded-lm-md border"
              :class="ctx.active === end ? 'border-lm-accent ring-1 ring-lm-accent' : 'border-lm-border'"
            >
              <button
                type="button"
                :data-testid="`archive-${end}-earlier`"
                :aria-label="t('archive.earlier', { end: t(`archive.${end}`) })"
                :disabled="!canNudge(ctx, end, -1)"
                class="grid w-11 shrink-0 place-items-center text-lm-text hover:bg-lm-surface-muted disabled:opacity-30"
                @click="send({ type: 'NUDGE', end, dir: -1 })"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
              </button>
              <button
                type="button"
                :data-testid="`archive-${end}`"
                :data-epoch="epoch(ctx[end])"
                :aria-pressed="ctx.active === end"
                class="min-h-[52px] min-w-0 flex-1 py-1 text-center"
                @click="editEnd(end)"
              >
                <span class="block text-lm-caption text-lm-text-muted">{{ t(`archive.${end}`) }}</span>
                <template v-if="ctx[end]">
                  <span class="text-lm-body font-bold tabular-nums">{{ formatHhmm(ctx[end]!, clock) }}</span>
                  <span class="block whitespace-nowrap text-lm-caption text-lm-text-muted sm:ml-1.5 sm:inline sm:text-lm-body-sm">{{ dayLabel(ctx[end]!) }}</span>
                </template>
                <span v-else class="block text-lm-body-sm text-lm-text-muted">{{ t('archive.unset') }}</span>
              </button>
              <button
                type="button"
                :data-testid="`archive-${end}-later`"
                :aria-label="t('archive.later', { end: t(`archive.${end}`) })"
                :disabled="!canNudge(ctx, end, 1)"
                class="grid w-11 shrink-0 place-items-center text-lm-text hover:bg-lm-surface-muted disabled:opacity-30"
                @click="send({ type: 'NUDGE', end, dir: 1 })"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
              </button>
            </div>
          </div>

          <div role="group" :aria-label="t('archive.presets')" class="flex flex-wrap items-center gap-1.5">
            <span class="mr-0.5 text-lm-body-sm text-lm-text-muted" aria-hidden="true">{{ t('archive.presetLead') }}</span>
            <button
              v-for="hours in PRESETS"
              :key="String(hours)"
              type="button"
              :data-testid="`archive-preset-${hours ?? 'all'}`"
              :aria-label="hours === null ? t('archive.presetAllLong') : t('archive.presetHours', { n: hours }, hours)"
              class="min-h-lm-touch min-w-11 whitespace-nowrap rounded-full border border-lm-border bg-lm-surface-muted px-3 max-[359px]:px-2 text-lm-body-sm font-medium hover:border-lm-accent lg:min-h-9"
              @click="preset(hours)"
            >
              {{ hours === null ? t('archive.presetAll') : t('archive.hoursDuration', { n: hours }) }}
            </button>
          </div>

          <p role="status" data-testid="archive-hint" class="text-lm-body-sm font-semibold text-lm-accent">{{ hint }}</p>

          <!-- Días: solo por debajo de `lg`, donde se ve uno a la vez. -->
          <div role="group" :aria-label="t('archive.days')" class="grid auto-cols-fr grid-flow-col gap-1.5 lg:hidden">
            <button
              v-for="day in days"
              :key="day.key"
              type="button"
              :data-testid="`archive-day-${day.key}`"
              :aria-pressed="day.key === dayKey"
              :disabled="day.count === 0"
              class="min-h-lm-touch rounded-lm-md border px-1 text-lm-label leading-tight disabled:opacity-40"
              :class="day.key === dayKey ? 'border-lm-accent bg-lm-accent-soft font-bold text-lm-text' : 'border-lm-border text-lm-text-muted'"
              @click="dayKey = day.key"
            >
              {{ keyLabel(day.key) }}
            </button>
          </div>

          <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
          <div class="space-y-1.5" data-testid="archive-grid" @keydown="onGridKeydown" @mouseleave="hovered = null">
            <div
              v-for="day in days"
              :key="day.key"
              role="group"
              :aria-label="t('archive.hours', { day: keyLabel(day.key, true) })"
              class="items-center gap-3 lg:flex"
              :class="day.key === dayKey ? '' : 'hidden'"
            >
              <span class="hidden w-24 shrink-0 text-lm-body-sm font-semibold first-letter:uppercase lg:block" aria-hidden="true">{{ keyLabel(day.key) }}</span>
              <div class="grid flex-1 grid-cols-6 gap-1 sm:grid-cols-8 lg:grid-cols-[repeat(24,minmax(0,1fr))]">
                <button
                  v-for="h in day.hours"
                  :key="h.hour"
                  type="button"
                  data-hour
                  :data-testid="`archive-hour-${day.key}-${h.hour}`"
                  :data-state="h.first === null ? 'none' : h.partial ? 'partial' : 'full'"
                  :data-in-range="inRange(h)"
                  :disabled="h.first === null"
                  :tabindex="`${day.key}-${h.hour}` === tabStop ? 0 : -1"
                  :aria-label="hourLabel(day.key, h)"
                  class="relative h-11 overflow-hidden rounded-lm-sm text-lm-body-sm tabular-nums transition-colors lg:h-10"
                  :class="hourClass(h)"
                  @click="pick(h)"
                  @mouseenter="hovered = h.last"
                >
                  <!-- trama además de color: el hueco no depende de distinguir tonos -->
                  <span
                    v-if="h.partial"
                    aria-hidden="true"
                    class="lm-gap-hatch absolute inset-x-0 bottom-0 h-1.5"
                  />
                  <span v-else-if="h.first === null" aria-hidden="true" class="absolute left-1/2 top-1/2 h-px w-6 -translate-x-1/2 -rotate-[30deg] bg-lm-text-muted" />
                  {{ String(h.hour).padStart(2, '0') }}
                </button>
              </div>
            </div>
          </div>

          <ul class="flex flex-wrap gap-x-4 gap-y-1 text-lm-label text-lm-text-muted" aria-hidden="true">
            <li class="flex items-center gap-1.5"><span class="h-3.5 w-3.5 rounded border border-lm-border bg-lm-surface-muted" />{{ t('archive.legendFull') }}</li>
            <li class="flex items-center gap-1.5"><span class="lm-gap-hatch h-1.5 w-3.5" />{{ t('archive.legendPartial') }}</li>
            <li class="flex items-center gap-1.5"><span class="h-px w-3.5 -rotate-[30deg] bg-lm-text-muted" />{{ t('archive.legendNone') }}</li>
          </ul>
        </div>
      </div>

      <div
        v-if="picking || range"
        class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-lm-border px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 md:px-5 md:pb-3"
      >
        <div data-testid="archive-summary" role="status" class="min-w-0 flex-1 basis-60 text-lm-label text-lm-text-muted">
          <template v-if="summary">
            <p class="text-lm-body-sm font-semibold text-lm-text">{{ summary.main }}</p>
            <p>{{ summary.shown }} {{ summary.gaps }}</p>
          </template>
        </div>
        <div class="flex flex-1 justify-end gap-2 sm:flex-none">
          <button
            v-if="range"
            type="button"
            data-testid="archive-exit"
            class="min-h-lm-touch flex-1 whitespace-nowrap rounded-lm-md border border-lm-border px-4 text-lm-body-sm font-semibold hover:bg-lm-surface-muted sm:flex-none"
            @click="exit"
          >
            {{ hideLive ? t('archive.exit') : t('archive.exitLive') }}
          </button>
          <button
            type="button"
            data-testid="archive-apply"
            :disabled="!chosen"
            class="min-h-lm-touch flex-1 whitespace-nowrap rounded-lm-md bg-lm-primary px-5 text-lm-body-sm font-semibold text-lm-on-primary disabled:opacity-40 sm:flex-none"
            @click="apply"
          >
            {{ t('archive.apply') }}
          </button>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.lm-gap-hatch {
  background: repeating-linear-gradient(45deg, rgb(var(--lm-late-dot)) 0 3px, transparent 3px 6px);
}
</style>
