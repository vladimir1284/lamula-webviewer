<script setup lang="ts">
// Formulario de una regla. Sin estado propio de la regla: el borrador vive en
// `alertRulesMachine` y cada cambio sale como `patch`.
import { computed, ref } from 'vue'
import type { AlertTriggerConfig, Radar } from '#shared/contract'
import type { RuleDraft } from '~/utils/alerts/rule-form'
import { coverageOf, draftIssue, fromClock, toClock } from '~/utils/alerts/rule-form'
import { GEOLOCATION_TIMEOUT_MS } from '~/utils/map/view-handle'

const props = defineProps<{
  draft: RuleDraft
  radars: Radar[]
  /** centro de lo que se ve en el mapa, leído al pulsar */
  mapCenter: () => { lat: number, lon: number } | null
  /** radar preseleccionado al pasar a «radar completo» */
  defaultSite: string | null
  saving: boolean
  failed: boolean
}>()

const emit = defineEmits<{
  change: [patch: Partial<RuleDraft>]
  save: []
  cancel: []
}>()

const { t } = useI18n()

const issue = computed(() => draftIssue(props.draft, props.radars))
const coverage = computed(() => coverageOf(props.draft, props.radars))
const located = computed(() => props.draft.lat != null && props.draft.lon != null)

function setScope(scope: string) {
  if (scope === 'site') emit('change', { scope, siteId: props.draft.siteId ?? props.defaultSite })
  else emit('change', { scope: 'point' })
}

const locating = ref(false)
const locateFailed = ref(false)

// 3 decimales ≈ 100 m: de sobra para un radio de kilómetros, y evita guardar
// la puerta exacta de una casa.
const coarse = (n: number): number => Math.round(n * 1000) / 1000
function setPoint(point: { lat: number, lon: number }) {
  locateFailed.value = false
  emit('change', { lat: coarse(point.lat), lon: coarse(point.lon) })
}

function useMyLocation() {
  if (!navigator.geolocation) {
    locateFailed.value = true
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      locating.value = false
      setPoint({ lat: pos.coords.latitude, lon: pos.coords.longitude })
    },
    () => {
      locating.value = false
      locateFailed.value = true
    },
    { timeout: GEOLOCATION_TIMEOUT_MS },
  )
}

function useMapCenter() {
  const center = props.mapCenter()
  if (center) setPoint(center)
}

function setTrigger<K extends keyof AlertTriggerConfig>(key: K, patch: Partial<AlertTriggerConfig[K]>) {
  emit('change', {
    triggers: { ...props.draft.triggers, [key]: { ...props.draft.triggers[key], ...patch } },
  })
}

/** Un campo vacío o fuera de rango no puede llegar así a la regla. */
function onNumber(event: Event, current: number, min: number, max: number, apply: (n: number) => void) {
  const input = event.target as HTMLInputElement
  const n = input.valueAsNumber
  const next = Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : current
  // A mano: si el resultado es el que ya había, Vue no repinta el campo y se
  // vería un número distinto del que se guarda.
  input.value = String(next)
  apply(next)
}

const TRIGGERS = computed(() => [
  { key: 'tvs' as const, threshold: null },
  { key: 'cellDbz' as const, threshold: { field: 'minDbz', min: 30, max: 75 } },
  ...(props.draft.scope === 'point'
    ? [
        { key: 'forecastEntry' as const, threshold: { field: 'minDbz', min: 30, max: 75 } },
        { key: 'lightning' as const, threshold: { field: 'minStrikes', min: 1, max: 100 } },
      ]
    : []),
  { key: 'meso' as const, threshold: { field: 'minRank', min: 1, max: 10 } },
  { key: 'radarDown' as const, threshold: { field: 'minMinutes', min: 5, max: 1440 } },
])
const thresholdValue = (key: keyof AlertTriggerConfig, field: string): number =>
  (props.draft.triggers[key] as unknown as Record<string, number>)[field]!

function toggleQuiet(on: boolean) {
  emit('change', {
    quietHours: on
      ? { fromMinute: 22 * 60, toMinute: 7 * 60, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }
      : null,
  })
}
function setQuiet(end: 'fromMinute' | 'toMinute', value: string) {
  const minute = fromClock(value)
  if (minute !== null && props.draft.quietHours) {
    emit('change', { quietHours: { ...props.draft.quietHours, [end]: minute } })
  }
}

const checked = (event: Event): boolean => (event.target as HTMLInputElement).checked
const field = 'min-h-11 rounded-lm-md border border-lm-border bg-lm-surface-muted px-2 text-lm-text md:min-h-9'
const button = `${field} hover:border-lm-accent disabled:opacity-50`
</script>

<template>
  <form data-testid="alert-rule-form" class="space-y-4" @submit.prevent="issue || emit('save')">
    <label class="block space-y-1">
      <span class="text-lm-text-muted">{{ t('alerts.rules.form.name') }}</span>
      <input
        :value="draft.name"
        maxlength="80"
        data-testid="rule-name"
        :class="[field, 'w-full']"
        @input="emit('change', { name: ($event.target as HTMLInputElement).value })"
      >
    </label>

    <LmSegmented
      :model-value="draft.scope"
      :label="t('alerts.rules.form.scope')"
      :options="[
        { value: 'point', label: t('alerts.rules.form.scopePoint') },
        { value: 'site', label: t('alerts.rules.form.scopeSite') },
      ]"
      testid-prefix="rule-scope"
      @update:model-value="setScope"
    />

    <label v-if="draft.scope === 'site'" class="block space-y-1">
      <span class="text-lm-text-muted">{{ t('alerts.rules.form.site') }}</span>
      <select
        :value="draft.siteId ?? ''"
        data-testid="rule-site"
        :class="[field, 'w-full']"
        @change="emit('change', { siteId: ($event.target as HTMLSelectElement).value })"
      >
        <option v-for="r in radars" :key="r.site_id" :value="r.site_id">{{ r.site_id }}</option>
      </select>
    </label>

    <fieldset v-else class="space-y-2">
      <legend class="text-lm-text-muted">{{ t('alerts.rules.form.location') }}</legend>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" data-testid="rule-my-location" :disabled="locating" :class="button" @click="useMyLocation">
          {{ t(locating ? 'alerts.rules.form.locating' : 'alerts.rules.form.myLocation') }}
        </button>
        <button type="button" data-testid="rule-map-center" :class="button" @click="useMapCenter">
          {{ t('alerts.rules.form.mapCenter') }}
        </button>
      </div>
      <p v-if="locateFailed" role="alert" class="text-lm-caption text-lm-alert">{{ t('alerts.rules.form.locateFailed') }}</p>
      <p v-if="located" data-testid="rule-point" class="text-lm-caption text-lm-text-muted">
        {{ draft.lat!.toFixed(3) }}, {{ draft.lon!.toFixed(3) }}
        <template v-if="coverage">· {{ t('alerts.rules.form.nearest', { site: coverage.siteId, km: coverage.km }) }}</template>
      </p>
      <p v-if="coverage?.level === 'far'" role="status" data-testid="rule-far" class="text-lm-caption text-lm-late">
        {{ t('alerts.rules.form.far') }}
      </p>
      <label class="flex items-center justify-between gap-3">
        <span>{{ t('alerts.rules.form.radius') }}</span>
        <input
          type="number"
          min="1"
          max="460"
          :value="draft.radiusKm"
          data-testid="rule-radius"
          :class="[field, 'w-24']"
          @change="onNumber($event, draft.radiusKm, 1, 460, n => emit('change', { radiusKm: n }))"
        >
      </label>
    </fieldset>

    <fieldset class="space-y-1">
      <legend class="text-lm-text-muted">{{ t('alerts.rules.form.triggers') }}</legend>
      <div v-for="x in TRIGGERS" :key="x.key" class="flex min-h-11 items-center justify-between gap-3 md:min-h-9">
        <label class="flex flex-1 items-center gap-2">
          <input
            type="checkbox"
            :checked="draft.triggers[x.key].enabled"
            :data-testid="`rule-trigger-${x.key}`"
            @change="setTrigger(x.key, { enabled: checked($event) })"
          >
          {{ t(`alerts.rules.triggers.${x.key}`) }}
        </label>
        <label v-if="x.threshold && draft.triggers[x.key].enabled" class="flex items-center gap-1.5 text-lm-caption text-lm-text-muted">
          {{ t(`alerts.rules.thresholds.${x.key}`) }}
          <input
            type="number"
            :min="x.threshold.min"
            :max="x.threshold.max"
            :value="thresholdValue(x.key, x.threshold.field)"
            :data-testid="`rule-threshold-${x.key}`"
            :class="[field, 'w-16']"
            @change="onNumber($event, thresholdValue(x.key, x.threshold.field), x.threshold.min, x.threshold.max, n => setTrigger(x.key, { [x.threshold!.field]: n }))"
          >
        </label>
      </div>
    </fieldset>

    <fieldset class="space-y-2">
      <legend class="sr-only">{{ t('alerts.rules.form.quiet') }}</legend>
      <label class="flex min-h-11 items-center gap-2 md:min-h-9">
        <input type="checkbox" :checked="draft.quietHours != null" data-testid="rule-quiet" @change="toggleQuiet(checked($event))">
        {{ t('alerts.rules.form.quiet') }}
      </label>
      <template v-if="draft.quietHours">
        <div class="flex items-center gap-2">
          <input
            type="time"
            :value="toClock(draft.quietHours.fromMinute)"
            :aria-label="t('alerts.rules.form.quietFrom')"
            data-testid="rule-quiet-from"
            :class="field"
            @change="setQuiet('fromMinute', ($event.target as HTMLInputElement).value)"
          >
          <span aria-hidden="true">–</span>
          <input
            type="time"
            :value="toClock(draft.quietHours.toMinute)"
            :aria-label="t('alerts.rules.form.quietTo')"
            data-testid="rule-quiet-to"
            :class="field"
            @change="setQuiet('toMinute', ($event.target as HTMLInputElement).value)"
          >
        </div>
        <label v-if="draft.triggers.tvs.enabled" class="flex min-h-11 items-center gap-2 md:min-h-9">
          <input
            type="checkbox"
            :checked="draft.triggers.tvs.ignoreQuiet"
            data-testid="rule-tvs-ignores-quiet"
            @change="setTrigger('tvs', { ignoreQuiet: checked($event) })"
          >
          {{ t('alerts.rules.form.tvsIgnoresQuiet') }}
        </label>
      </template>
    </fieldset>

    <p v-if="issue" data-testid="rule-issue" role="status" class="text-lm-caption text-lm-late">{{ t(`alerts.rules.issues.${issue}`) }}</p>
    <p v-if="failed" role="alert" data-testid="rule-failed" class="text-lm-caption text-lm-alert">{{ t('alerts.ui.error') }}</p>

    <div class="grid grid-cols-2 gap-2">
      <button type="button" data-testid="rule-cancel" :disabled="saving" :class="button" @click="emit('cancel')">
        {{ t('alerts.rules.form.cancel') }}
      </button>
      <button
        type="submit"
        data-testid="rule-save"
        :disabled="saving || issue !== null"
        class="min-h-11 rounded-lm-md bg-lm-accent px-2 font-bold text-lm-on-accent hover:brightness-110 disabled:opacity-50 md:min-h-9"
      >
        {{ t(saving ? 'alerts.ui.working' : 'alerts.rules.form.save') }}
      </button>
    </div>
  </form>
</template>
