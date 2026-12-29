<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type { AdminAlertsOverview, AdminDevice, SimulationResult, TestResult } from '#shared/contract'
import { SIMULATED_TRIGGERS, deviceCode } from '#shared/contract'

const { t } = useI18n()
const localePath = useLocalePath()

useHead({
  title: t('admin.alerts.pageTitle'),
  meta: [{ name: 'robots', content: 'noindex' }],
})

const data = ref<AdminAlertsOverview | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)

/** Edición local de cada dispositivo, hasta que se guarda. */
const drafts = reactive<Record<string, { isTester: boolean, label: string }>>({})

const testers = computed(() => data.value?.devices.filter(d => d.isTester) ?? [])
const testerRules = computed(() => {
  const hashes = new Set(testers.value.map(d => d.endpointHash))
  return data.value?.rules.filter(r => hashes.has(r.endpointHash)) ?? []
})

const deviceName = (hash: string): string =>
  data.value?.devices.find(d => d.endpointHash === hash)?.label ?? deviceCode(hash)
const rulesOf = (d: AdminDevice) => data.value!.rules.filter(r => r.endpointHash === d.endpointHash)
const when = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`

async function onFailure(err: unknown, fallback: string): Promise<string | null> {
  const e = err as { statusCode?: number, statusMessage?: string, data?: { statusMessage?: string } }
  if (e.statusCode === 401) {
    await navigateTo(localePath('/admin/login'))
    return null
  }
  return e.data?.statusMessage || e.statusMessage || fallback
}

async function load() {
  error.value = null
  try {
    const before = new Map(data.value?.devices.map(d => [d.endpointHash, d]))
    data.value = await $fetch<AdminAlertsOverview>('/api/admin/alerts')
    for (const d of data.value.devices) {
      // Refrescar no puede tirar una edición sin guardar.
      const draft = drafts[d.endpointHash]
      const old = before.get(d.endpointHash)
      if (draft && old && (draft.isTester !== old.isTester || draft.label !== (old.label ?? ''))) continue
      drafts[d.endpointHash] = { isTester: d.isTester, label: d.label ?? '' }
    }
    // Un dispositivo que dejó de ser tester no puede seguir elegido.
    const valid = new Set(testers.value.map(d => d.endpointHash))
    delivery.hashes = delivery.hashes.filter(h => valid.has(h))
  }
  catch (err) {
    error.value = await onFailure(err, t('admin.alerts.loadError'))
  }
}

async function saveDevice(d: AdminDevice) {
  try {
    await $fetch(`/api/admin/alerts/devices/${d.endpointHash}`, { method: 'PUT', body: drafts[d.endpointHash] })
    Reflect.deleteProperty(drafts, d.endpointHash)
    await load()
  }
  catch (err) {
    error.value = await onFailure(err, t('admin.alerts.loadError'))
  }
}

const delivery = reactive({
  hashes: [] as string[],
  title: t('admin.alerts.delivery.defaultTitle'),
  body: t('admin.alerts.delivery.defaultBody'),
  url: '/',
  outcome: '',
})

async function sendDelivery() {
  const n = delivery.hashes.length
  if (busy.value || n === 0 || !confirm(t('admin.alerts.delivery.confirm', { n }))) return
  busy.value = true
  delivery.outcome = ''
  try {
    const res = await $fetch<{ sent: number, total: number, results: TestResult[] }>('/api/admin/alerts/test', {
      method: 'POST',
      body: { endpointHashes: delivery.hashes, title: delivery.title, body: delivery.body, url: delivery.url },
    })
    delivery.outcome = t('admin.alerts.delivery.sent', { sent: res.sent, total: res.total })
    await load()
  }
  catch (err) {
    delivery.outcome = await onFailure(err, t('admin.alerts.sendError')) ?? ''
  }
  finally {
    busy.value = false
  }
}

const simulation = reactive({
  ruleId: '',
  trigger: 'cell_dbz' as (typeof SIMULATED_TRIGGERS)[number],
  // `v-model.number` deja una cadena vacía cuando se borra el campo.
  dbz: '' as number | '',
  rank: '' as number | '',
  distanceKm: '' as number | '',
  outcome: '',
})

function outcomeText(res: SimulationResult): string {
  if (!res.fired) {
    return t('admin.alerts.simulation.blocked', { reason: t(`admin.alerts.blocks.${res.reason}`) })
  }
  return res.result.ok
    ? t('admin.alerts.simulation.fired', { title: res.title })
    : t('admin.alerts.simulation.failed', { error: res.result.error ?? '' })
}

async function sendSimulation() {
  const rule = testerRules.value.find(r => r.id === simulation.ruleId)
  if (busy.value || !rule) return
  if (!confirm(t('admin.alerts.simulation.confirm', { device: deviceName(rule.endpointHash) }))) return
  busy.value = true
  simulation.outcome = ''
  try {
    const res = await $fetch<SimulationResult>('/api/admin/alerts/simulate', {
      method: 'POST',
      body: {
        ruleId: rule.id,
        trigger: simulation.trigger,
        dbz: simulation.dbz === '' ? null : simulation.dbz,
        rank: simulation.rank === '' ? null : simulation.rank,
        distanceKm: simulation.distanceKm === '' ? null : simulation.distanceKm,
      },
    })
    simulation.outcome = outcomeText(res)
    await load()
  }
  catch (err) {
    simulation.outcome = await onFailure(err, t('admin.alerts.sendError')) ?? ''
  }
  finally {
    busy.value = false
  }
}

onMounted(load)

const field = 'w-full rounded-lm-sm border border-lm-border bg-lm-surface-muted p-2 text-xs text-lm-text'
const card = 'rounded-lm-md border border-lm-border bg-lm-surface p-5 space-y-3'
const action = 'rounded-lm-sm bg-lm-accent px-3 py-1.5 text-xs font-bold text-lm-on-accent hover:brightness-110 disabled:opacity-50'
</script>

<template>
  <div class="min-h-screen bg-lm-canvas p-6 text-lm-text">
    <main class="mx-auto max-w-6xl space-y-6">
      <header class="flex items-center justify-between border-b border-lm-border pb-4">
        <div>
          <h1 class="text-xl font-bold text-lm-accent">{{ t('admin.alerts.title') }}</h1>
          <p class="text-xs text-lm-text-muted">{{ t('admin.alerts.subtitle') }}</p>
          <AdminNav class="mt-2" />
        </div>
        <button
          type="button"
          class="rounded-lm-sm border border-lm-border bg-lm-surface px-3 py-1.5 text-xs hover:bg-lm-surface-muted"
          @click="load"
        >
          {{ t('admin.alerts.refresh') }}
        </button>
      </header>

      <p v-if="error" role="alert" class="text-xs text-lm-alert">{{ error }}</p>
      <p v-else-if="!data" class="py-6 text-center text-xs text-lm-text-muted">{{ t('admin.alerts.loading') }}</p>

      <template v-if="data">
        <section :class="card" data-testid="alerts-engine">
          <p class="text-sm font-bold" :class="data.engine.stale ? 'text-lm-alert' : 'text-lm-accent'">
            {{ t(data.engine.stale ? 'admin.alerts.engine.stale' : 'admin.alerts.engine.ok') }}
          </p>
          <p class="text-xs text-lm-text-muted">
            {{ data.engine.lastTickAt ? t('admin.alerts.engine.lastTick', { time: when(data.engine.lastTickAt) }) : t('admin.alerts.engine.never') }}
            <span v-if="data.engine.errors > 0" class="text-lm-alert">· {{ t('admin.alerts.engine.errors', { n: data.engine.errors }) }}</span>
          </p>
          <p v-if="!data.canSend" role="alert" class="text-xs text-lm-alert">{{ t('admin.alerts.engine.cannotSend') }}</p>
        </section>

        <section :class="card">
          <h2 class="text-sm font-bold">{{ t('admin.alerts.devices.title') }}</h2>
          <p v-if="data.devices.length === 0" class="text-xs text-lm-text-muted">{{ t('admin.alerts.devices.empty') }}</p>
          <article
            v-for="d in data.devices"
            :key="d.endpointHash"
            data-testid="alerts-device"
            :data-code="deviceCode(d.endpointHash)"
            class="space-y-2 border-t border-lm-border pt-3 text-xs"
          >
            <div class="flex flex-wrap items-center gap-3">
              <code class="font-bold">{{ deviceCode(d.endpointHash) }}</code>
              <span class="text-lm-text-muted">{{ d.platform }} · {{ d.locale ?? '—' }}</span>
              <span class="text-lm-text-muted">
                {{ d.lastOkAt ? t('admin.alerts.devices.lastOk', { time: when(d.lastOkAt) }) : t('admin.alerts.devices.neverOk') }}
              </span>
              <span v-if="d.failCount > 0" class="text-lm-alert">{{ t('admin.alerts.devices.fails', { n: d.failCount }) }}</span>
            </div>
            <p class="break-all text-lm-text-muted">{{ d.userAgent }}</p>
            <form v-if="drafts[d.endpointHash]" class="flex flex-wrap items-center gap-3" @submit.prevent="saveDevice(d)">
              <label class="flex items-center gap-1.5">
                <input v-model="drafts[d.endpointHash]!.isTester" type="checkbox" data-testid="device-tester">
                {{ t('admin.alerts.devices.tester') }}
              </label>
              <input
                v-model="drafts[d.endpointHash]!.label"
                maxlength="60"
                :aria-label="t('admin.alerts.devices.label')"
                :placeholder="t('admin.alerts.devices.labelPlaceholder')"
                data-testid="device-label"
                class="rounded-lm-sm border border-lm-border bg-lm-surface-muted p-1.5"
              >
              <button type="submit" data-testid="device-save" class="font-semibold text-lm-accent hover:underline">
                {{ t('admin.alerts.devices.save') }}
              </button>
            </form>
            <p v-if="rulesOf(d).length === 0" class="text-lm-late">{{ t('admin.alerts.devices.noRules') }}</p>
            <ul v-else class="space-y-1 text-lm-text-muted">
              <li v-for="r in rulesOf(d)" :key="r.id">
                <span class="text-lm-text">{{ r.name }}</span>
                · {{ r.scope === 'site' ? r.siteId : `${r.radiusKm} km` }}
                · {{ r.triggers.map(x => t(`admin.alerts.triggers.${x}`)).join(', ') }}
                <span v-if="!r.enabled">({{ t('admin.alerts.devices.paused') }})</span>
              </li>
            </ul>
          </article>
        </section>

        <div class="grid gap-6 md:grid-cols-2">
          <form :class="card" @submit.prevent="sendSimulation">
            <h2 class="text-sm font-bold">{{ t('admin.alerts.simulation.title') }}</h2>
            <p class="text-xs text-lm-text-muted">{{ t('admin.alerts.simulation.help') }}</p>
            <label class="block space-y-1 text-xs">
              <span>{{ t('admin.alerts.simulation.rule') }}</span>
              <select v-model="simulation.ruleId" required data-testid="sim-rule" :class="field">
                <option v-for="r in testerRules" :key="r.id" :value="r.id">{{ deviceName(r.endpointHash) }} — {{ r.name }}</option>
              </select>
            </label>
            <label class="block space-y-1 text-xs">
              <span>{{ t('admin.alerts.simulation.trigger') }}</span>
              <select v-model="simulation.trigger" data-testid="sim-trigger" :class="field">
                <option v-for="x in SIMULATED_TRIGGERS" :key="x" :value="x">{{ t(`admin.alerts.triggers.${x}`) }}</option>
              </select>
            </label>
            <div v-if="simulation.trigger !== 'radar_down'" class="grid grid-cols-2 gap-3 text-xs">
              <label v-if="simulation.trigger === 'cell_dbz' || simulation.trigger === 'forecast_entry'" class="block space-y-1">
                <span>{{ t('admin.alerts.simulation.dbz') }}</span>
                <input v-model.number="simulation.dbz" type="number" min="5" max="80" data-testid="sim-dbz" :class="field">
              </label>
              <label v-else class="block space-y-1">
                <span>{{ t('admin.alerts.simulation.rank') }}</span>
                <input v-model.number="simulation.rank" type="number" min="1" max="25" :class="field">
              </label>
              <label class="block space-y-1">
                <span>{{ t('admin.alerts.simulation.distance') }}</span>
                <input v-model.number="simulation.distanceKm" type="number" min="0" max="460" step="any" :class="field">
              </label>
            </div>
            <button type="submit" :disabled="busy || !simulation.ruleId" data-testid="sim-send" :class="action">
              {{ t('admin.alerts.simulation.send') }}
            </button>
            <p role="status" data-testid="sim-outcome" class="text-xs">{{ simulation.outcome }}</p>
          </form>

          <form :class="card" @submit.prevent="sendDelivery">
            <h2 class="text-sm font-bold">{{ t('admin.alerts.delivery.title') }}</h2>
            <p class="text-xs text-lm-text-muted">{{ t('admin.alerts.delivery.help') }}</p>
            <fieldset class="space-y-1 text-xs">
              <legend>{{ t('admin.alerts.delivery.recipients') }}</legend>
              <p v-if="testers.length === 0" class="text-lm-late">{{ t('admin.alerts.delivery.noTesters') }}</p>
              <label v-for="d in testers" :key="d.endpointHash" class="flex items-center gap-1.5">
                <input v-model="delivery.hashes" type="checkbox" :value="d.endpointHash" data-testid="delivery-recipient">
                {{ d.label ?? deviceCode(d.endpointHash) }}
              </label>
            </fieldset>
            <label class="block space-y-1 text-xs">
              <span>{{ t('admin.alerts.delivery.titleLabel') }}</span>
              <input v-model="delivery.title" required maxlength="100" :class="field">
            </label>
            <label class="block space-y-1 text-xs">
              <span>{{ t('admin.alerts.delivery.bodyLabel') }}</span>
              <textarea v-model="delivery.body" required maxlength="300" rows="2" :class="field" />
            </label>
            <label class="block space-y-1 text-xs">
              <span>{{ t('admin.alerts.delivery.urlLabel') }}</span>
              <input v-model="delivery.url" required maxlength="500" pattern="/([^\/\s\\][^\s\\]*)?" :class="field">
            </label>
            <button type="submit" :disabled="busy || delivery.hashes.length === 0" data-testid="delivery-send" :class="action">
              {{ t('admin.alerts.delivery.send') }}
            </button>
            <p role="status" data-testid="delivery-outcome" class="text-xs">{{ delivery.outcome }}</p>
          </form>
        </div>

        <section :class="card">
          <h2 class="text-sm font-bold">{{ t('admin.alerts.history.title') }}</h2>
          <p v-if="data.deliveries.length === 0" class="text-xs text-lm-text-muted">{{ t('admin.alerts.history.empty') }}</p>
          <ul v-else class="space-y-1 text-xs" data-testid="alerts-history">
            <li v-for="x in data.deliveries" :key="x.id" class="flex flex-wrap gap-x-3">
              <span class="text-lm-text-muted">{{ when(x.sentAt) }}</span>
              <span>{{ t(`admin.alerts.history.modes.${x.mode}`) }}</span>
              <span>{{ deviceName(x.endpointHash) }}</span>
              <span>{{ x.title }}</span>
              <span :class="x.error ? 'text-lm-alert' : 'text-lm-text-muted'">
                {{ x.httpStatus ?? t('admin.alerts.history.noResponse') }} {{ x.error }}
              </span>
            </li>
          </ul>
        </section>
      </template>
    </main>
  </div>
</template>
