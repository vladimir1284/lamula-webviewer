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
import { usePushSubscription } from '~/composables/usePushSubscription'

// Import explícito y no auto-import de Nuxt: así el test del componente puede
// interceptarlo con `vi.mock` y renderizar cada estado sin navegador real.

const { t, locale } = useI18n()
const { status, busy, error, subscribe, unsubscribe } = usePushSubscription()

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
    class="w-80 rounded-lg border border-slate-500 bg-slate-800 p-0 text-slate-100 backdrop:bg-slate-950/60"
  >
    <div class="flex items-center justify-between border-b border-slate-700 px-4 py-2">
      <h2 id="alerts-title" class="text-sm font-bold">{{ t('alerts.ui.title') }}</h2>
      <form method="dialog">
        <button
          data-testid="alerts-close"
          :aria-label="t('common.close')"
          class="rounded px-2 py-1 text-slate-400 hover:bg-slate-700 hover:text-slate-100"
        >
          ✕
        </button>
      </form>
    </div>

    <div class="space-y-3 p-4 text-sm">
      <p data-testid="alerts-status" class="text-slate-300">
        {{ t(`alerts.ui.status.${status}`) }}
      </p>

      <button
        v-if="status === 'off' || status === 'on' || status === 'lapsed'"
        type="button"
        data-testid="alerts-toggle"
        :disabled="busy"
        class="flex min-h-11 w-full items-center justify-center rounded border border-slate-500 bg-slate-900 px-2 py-1.5 hover:bg-slate-700 disabled:opacity-50 md:min-h-0"
        @click="toggle"
      >
        {{ busy ? t('alerts.ui.working') : t(status === 'on' ? 'alerts.ui.disable' : 'alerts.ui.enable') }}
      </button>

      <!-- `denied` no se puede revertir desde JS: `requestPermission()` resuelve
           en `denied` sin preguntar. El único camino son los ajustes del sitio. -->
      <p v-if="status === 'blocked'" data-testid="alerts-blocked" role="alert" class="text-xs text-amber-300">
        {{ t('alerts.ui.blockedHelp') }}
      </p>

      <p v-if="status === 'lapsed'" data-testid="alerts-lapsed" class="text-xs text-amber-300">
        {{ t('alerts.ui.lapsedHelp') }}
      </p>

      <p v-if="error" data-testid="alerts-error" role="alert" class="text-xs text-red-300">
        {{ t('alerts.ui.error') }}
      </p>

      <p class="text-xs text-slate-400">
        {{ t('alerts.ui.note') }}
      </p>
    </div>
  </dialog>
</template>
