<script setup lang="ts">
// Diálogo de avisos push (D64, A2): la suscripción del dispositivo y sus
// reglas. <dialog> nativo como PrefsDialog: top-layer, focus-trap y Esc sin
// librería.
//
// Dos estados separados a propósito: `usePushSubscription` es del NAVEGADOR
// (permiso, service worker) y `alertRulesMachine` es del SERVIDOR. Las reglas
// solo existen mientras hay suscripción.
import { computed, ref, watch } from 'vue'
import { fromPromise } from 'xstate'
import { useMachine } from '@xstate/vue'
import type { AlertRule, Radar } from '#shared/contract'
import { deviceCode } from '#shared/contract'
// Import explícito y no auto-import de Nuxt: así el test del componente puede
// interceptarlo con `vi.mock` y renderizar cada estado sin navegador real.
import { usePushSubscription } from '~/composables/usePushSubscription'
import { type SaveInput, alertRulesMachine } from '~/machines/alert-rules'
import { newDraft } from '~/utils/alerts/rule-form'

const props = withDefaults(defineProps<{
  radars?: Radar[]
  /** radar que se está viendo, para una regla de «radar completo» */
  siteId?: string | null
  mapCenter?: () => { lat: number, lon: number } | null
}>(), { radars: () => [], siteId: null, mapCenter: () => null })

const { t, locale } = useI18n()
const localePath = useLocalePath()
const { status, busy, error, endpoint, endpointHash, subscribe, unsubscribe } = usePushSubscription()

// Con límite: una petición colgada dejaría el diálogo ocupado sin salida.
const api = () => ({ timeout: 15_000, headers: { 'x-push-endpoint': endpoint.value ?? '' } })
const { snapshot, send } = useMachine(alertRulesMachine.provide({
  actors: {
    loadRules: fromPromise(async () =>
      (await $fetch<{ rules: AlertRule[] }>('/api/alerts/rules', api())).rules),
    saveRule: fromPromise<unknown, SaveInput>(async ({ input }) => {
      await $fetch(input.id ? `/api/alerts/rules/${input.id}` : '/api/alerts/rules', {
        ...api(),
        method: input.id ? 'PUT' : 'POST',
        body: input.draft,
      })
    }),
    deleteRule: fromPromise<unknown, { id: string }>(async ({ input }) => {
      await $fetch(`/api/alerts/rules/${input.id}`, { ...api(), method: 'DELETE' })
    }),
  },
}))
const ctx = computed(() => snapshot.value.context)
const editing = computed(() => snapshot.value.matches('editing') || snapshot.value.matches('saving'))
const showList = computed(() => !editing.value && !['idle', 'loading', 'loadFailed'].some(s => snapshot.value.matches(s as 'idle')))
const settled = computed(() => snapshot.value.matches('list'))

const dialog = ref<HTMLDialogElement>()
const draft = () => newDraft(t('alerts.rules.defaultName'))

function open() {
  dialog.value?.showModal()
  if (status.value === 'on') send({ type: 'LOAD' })
}
defineExpose({ open })

// Quien acaba de activar los avisos y no tiene reglas no recibiría nada: el
// siguiente paso es crear la primera.
let justEnabled = false
async function enable() {
  justEnabled = true
  if (!await subscribe(locale.value)) justEnabled = false
}

// Único punto que carga las reglas al quedar suscrito: también cubre la
// reconciliación del arranque, que puede acabar con el diálogo ya abierto.
watch(status, (now) => {
  if (now === 'on' && dialog.value?.open) {
    send({ type: 'LOAD', firstDraft: justEnabled ? draft() : undefined })
  }
  if (now !== 'on') send({ type: 'RESET' })
  justEnabled = false
})

const confirmingOff = ref(false)
async function disable() {
  confirmingOff.value = false
  await unsubscribe()
}

function summary(rule: AlertRule): string {
  const where = rule.scope === 'site'
    ? t('alerts.rules.whereSite', { site: rule.siteId })
    : t('alerts.rules.wherePoint', { km: rule.radiusKm })
  const what = (['tvs', 'cellDbz', 'forecastEntry', 'lightning', 'meso', 'radarDown'] as const)
    .filter(k => rule.triggers[k].enabled)
    .map(k => t(`alerts.rules.triggers.${k}`))
  return [where, ...what].join(' · ')
}

const secondary = 'flex min-h-11 w-full items-center justify-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-2 py-1.5 hover:border-lm-accent disabled:opacity-50 md:min-h-0'
const primary = 'flex min-h-11 w-full items-center justify-center rounded-lm-md bg-lm-accent px-2 py-1.5 font-bold text-lm-on-accent hover:brightness-110 disabled:opacity-50 md:min-h-0'
const link = 'min-h-11 px-1 text-lm-accent hover:underline disabled:opacity-50 md:min-h-0'
</script>

<template>
  <dialog
    ref="dialog"
    data-testid="alerts-dialog"
    aria-labelledby="alerts-title"
    class="max-h-[calc(100dvh-2rem)] w-[24rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lm-panel border border-lm-border bg-lm-surface p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)]"
  >
    <div class="flex items-center justify-between border-b border-lm-border px-4 py-2">
      <h2 id="alerts-title" class="text-lm-body font-bold">{{ t('alerts.ui.title') }}</h2>
      <form method="dialog">
        <button
          data-testid="alerts-close"
          :aria-label="t('common.close')"
          class="rounded-lm-sm px-2 py-1 text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
        >
          ✕
        </button>
      </form>
    </div>

    <div class="space-y-3 p-4 text-lm-body-sm">
      <AlertRuleForm
        v-if="status === 'on' && editing && ctx.draft"
        :draft="ctx.draft"
        :radars="props.radars"
        :map-center="props.mapCenter"
        :default-site="props.siteId"
        :saving="snapshot.matches('saving')"
        :failed="ctx.failed"
        @change="send({ type: 'CHANGE', patch: $event })"
        @save="send({ type: 'SAVE' })"
        @cancel="send({ type: 'CANCEL' })"
      />

      <template v-else>
        <p data-testid="alerts-status" class="text-lm-text">
          {{ t(`alerts.ui.status.${status}`) }}
        </p>

        <button
          v-if="status === 'off' || status === 'lapsed'"
          type="button"
          data-testid="alerts-toggle"
          :disabled="busy"
          :class="primary"
          @click="enable"
        >
          {{ t(busy ? 'alerts.ui.working' : 'alerts.ui.enable') }}
        </button>

        <!-- `denied` no se puede revertir desde JS: `requestPermission()` resuelve
             en `denied` sin preguntar. El único camino son los ajustes del sitio. -->
        <p v-if="status === 'blocked'" data-testid="alerts-blocked" role="alert" class="text-lm-caption text-lm-late">
          {{ t('alerts.ui.blockedHelp') }}
        </p>

        <p v-if="status === 'lapsed'" data-testid="alerts-lapsed" class="text-lm-caption text-lm-late">
          {{ t('alerts.ui.lapsedHelp') }}
        </p>

        <template v-if="status === 'on'">
          <p v-if="snapshot.matches('loading')" class="text-lm-text-muted">{{ t('alerts.ui.working') }}</p>
          <div v-else-if="snapshot.matches('loadFailed')" class="space-y-2">
            <p role="alert" class="text-lm-alert">{{ t('alerts.rules.loadError') }}</p>
            <button type="button" :class="secondary" @click="send({ type: 'LOAD' })">{{ t('alerts.rules.retry') }}</button>
          </div>

          <template v-else-if="showList">
            <p v-if="ctx.rules.length === 0" role="status" data-testid="alerts-no-rules" class="text-lm-late">
              {{ t('alerts.rules.empty') }}
            </p>
            <ul v-else data-testid="alert-rules" class="divide-y divide-lm-border border-y border-lm-border">
              <li v-for="rule in ctx.rules" :key="rule.id" data-testid="alert-rule" class="space-y-1 py-2">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-semibold" :class="{ 'text-lm-text-muted': !rule.enabled }">{{ rule.name }}</span>
                  <span v-if="!rule.enabled" class="text-lm-caption text-lm-late">{{ t('alerts.rules.paused') }}</span>
                </div>
                <p class="text-lm-caption text-lm-text-muted">{{ summary(rule) }}</p>
                <div v-if="ctx.targetId === rule.id && snapshot.matches('confirmingDelete')" class="flex items-center gap-3">
                  <span>{{ t('alerts.rules.confirmDelete') }}</span>
                  <button type="button" data-testid="rule-delete-confirm" :class="link" @click="send({ type: 'CONFIRM_DELETE' })">{{ t('alerts.rules.delete') }}</button>
                  <button type="button" :class="link" @click="send({ type: 'CANCEL' })">{{ t('alerts.rules.form.cancel') }}</button>
                </div>
                <div v-else class="flex gap-3">
                  <button type="button" data-testid="rule-edit" :disabled="!settled" :class="link" @click="send({ type: 'EDIT', id: rule.id })">{{ t('alerts.rules.edit') }}</button>
                  <button type="button" data-testid="rule-toggle" :disabled="!settled" :class="link" @click="send({ type: 'TOGGLE', id: rule.id })">
                    {{ t(rule.enabled ? 'alerts.rules.pause' : 'alerts.rules.resume') }}
                  </button>
                  <button type="button" data-testid="rule-delete" :disabled="!settled" :class="link" @click="send({ type: 'ASK_DELETE', id: rule.id })">{{ t('alerts.rules.delete') }}</button>
                </div>
              </li>
            </ul>
            <p v-if="ctx.failed" role="alert" class="text-lm-caption text-lm-alert">{{ t('alerts.ui.error') }}</p>
            <button
              type="button"
              data-testid="rule-new"
              :disabled="!settled"
              :class="ctx.rules.length === 0 ? primary : secondary"
              @click="send({ type: 'NEW', draft: draft() })"
            >
              {{ t('alerts.rules.new') }}
            </button>
          </template>
        </template>

        <p v-if="error" data-testid="alerts-error" role="alert" class="text-lm-caption text-lm-alert">
          {{ t('alerts.ui.error') }}
        </p>

        <template v-if="status === 'on'">
          <!-- Desactivar borra las reglas en el servidor: se pregunta. -->
          <div v-if="confirmingOff" class="space-y-2" data-testid="alerts-off-confirm">
            <p class="text-lm-late">{{ t('alerts.ui.disableWarning') }}</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" :class="secondary" @click="confirmingOff = false">{{ t('alerts.rules.form.cancel') }}</button>
              <button type="button" data-testid="alerts-off" :disabled="busy" :class="secondary" @click="disable">{{ t('alerts.ui.disable') }}</button>
            </div>
          </div>
          <button v-else type="button" data-testid="alerts-toggle" :disabled="busy" :class="secondary" @click="confirmingOff = true">
            {{ t(busy ? 'alerts.ui.working' : 'alerts.ui.disable') }}
          </button>

          <!-- Para dictárselo a quien administra: identifica el dispositivo sin
               exponer el endpoint, que es una credencial. -->
          <p v-if="endpointHash" class="text-lm-caption text-lm-text-muted">
            {{ t('alerts.ui.deviceCode') }}
            <code data-testid="alerts-device-code" class="select-all text-lm-text">{{ deviceCode(endpointHash) }}</code>
          </p>
        </template>
      </template>

      <p class="text-lm-caption text-lm-text-muted">
        {{ t('alerts.ui.note') }}
        <NuxtLink :to="localePath('/privacy')" class="text-lm-accent underline">{{ t('privacy.link') }}</NuxtLink>
      </p>
    </div>
  </dialog>
</template>
