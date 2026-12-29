<script setup lang="ts">
// Diálogo de avisos push (decisión 64, fase A2 — alcance: solo suscripción).
// <dialog> nativo como PrefsDialog: top-layer, focus-trap y Esc sin librería.
//
// Existe porque el teléfono no siempre se deja enchufar al depurador de
// Chrome: sin este botón, suscribir un dispositivo exige la consola del
// navegador, y eso deja fuera al que más lo necesita.
//
// Las REGLAS no se gestionan aquí todavía. Esta versión solo da de alta y de
// baja el dispositivo; crear reglas sigue siendo trabajo de la API de A1.4.
import { ref } from 'vue'
import { deviceCode } from '#shared/contract'
import { usePushSubscription } from '~/composables/usePushSubscription'

// Import explícito y no auto-import de Nuxt: así el test del componente puede
// interceptarlo con `vi.mock` y renderizar cada estado sin navegador real.

const { t, locale } = useI18n()
const { status, busy, error, endpointHash, subscribe, unsubscribe } = usePushSubscription()

const dialog = ref<HTMLDialogElement>()

defineExpose({
  open: () => dialog.value?.showModal(),
})

async function toggle() {
  if (status.value === 'on') await unsubscribe()
  else await subscribe(locale.value)
}
</script>

<template>
  <dialog
    ref="dialog"
    data-testid="alerts-dialog"
    aria-labelledby="alerts-title"
    class="w-80 rounded-lm-panel border border-lm-border bg-lm-surface p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)]"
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
      <p data-testid="alerts-status" class="text-lm-text">
        {{ t(`alerts.ui.status.${status}`) }}
      </p>

      <button
        v-if="status === 'off' || status === 'on' || status === 'lapsed'"
        type="button"
        data-testid="alerts-toggle"
        :disabled="busy"
        class="flex min-h-11 w-full items-center justify-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-2 py-1.5 hover:border-lm-accent disabled:opacity-50 md:min-h-0"
        @click="toggle"
      >
        {{ busy ? t('alerts.ui.working') : t(status === 'on' ? 'alerts.ui.disable' : 'alerts.ui.enable') }}
      </button>

      <!-- `denied` no se puede revertir desde JS: `requestPermission()` resuelve
           en `denied` sin preguntar. El único camino son los ajustes del sitio. -->
      <p v-if="status === 'blocked'" data-testid="alerts-blocked" role="alert" class="text-lm-caption text-lm-late">
        {{ t('alerts.ui.blockedHelp') }}
      </p>

      <p v-if="status === 'lapsed'" data-testid="alerts-lapsed" class="text-lm-caption text-lm-late">
        {{ t('alerts.ui.lapsedHelp') }}
      </p>

      <p v-if="error" data-testid="alerts-error" role="alert" class="text-lm-caption text-lm-alert">
        {{ t('alerts.ui.error') }}
      </p>

      <!-- Para dictárselo a quien administra: identifica el dispositivo sin
           exponer el endpoint, que es una credencial. -->
      <p v-if="status === 'on' && endpointHash" class="text-lm-caption text-lm-text-muted">
        {{ t('alerts.ui.deviceCode') }}
        <code data-testid="alerts-device-code" class="select-all text-lm-text">{{ deviceCode(endpointHash) }}</code>
      </p>

      <p class="text-lm-caption text-lm-text-muted">
        {{ t('alerts.ui.note') }}
      </p>
    </div>
  </dialog>
</template>
