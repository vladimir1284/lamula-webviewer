<script setup lang="ts">
// Menú del botón ☰ de TimelineStrip (D28/F3): a diferencia de PrefsDialog
// (preferencias de display generales), este panel es exclusivo de la
// animación — cantidad de observaciones (pref persistida, antes vivía en
// PrefsDialog) y velocidad (estado efímero de animationMachine, no se
// guarda en prefs). Mismo patrón <dialog> nativo, stateless.
import { ref } from 'vue'
import type { UserPrefsSlice } from '../machines/viewer'

const { t } = useI18n()

withDefaults(defineProps<{
  animationFrames: number
  speed?: number
  /** false en la vista de mosaico (D48): no hay animación todavía, pero la
   * cantidad de observaciones sí define la ventana que dibuja la strip */
  showSpeed?: boolean
  /** seguimiento automático del último barrido */
  liveRefresh?: boolean
  /** oculta el seguimiento (instancia de casos: datos históricos fijos) */
  hideLive?: boolean
}>(), { speed: 1, showSpeed: true, liveRefresh: false, hideLive: false })

const emit = defineEmits<{
  setPref: [patch: Partial<UserPrefsSlice>]
  speed: [value: number]
  'set-live-refresh': [value: boolean]
}>()

const SPEEDS = [0.5, 1, 2]

const dialog = ref<HTMLDialogElement>()

defineExpose({
  open: () => dialog.value?.showModal(),
})
</script>

<template>
  <dialog
    ref="dialog"
    data-testid="timeline-menu-dialog"
    aria-labelledby="timeline-menu-title"
    class="w-72 rounded-lm-panel border border-lm-border bg-lm-surface p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)]"
  >
    <form method="dialog">
      <div class="flex items-center justify-between border-b border-lm-border px-4 py-2">
        <h2 id="timeline-menu-title" class="text-lm-body font-bold">{{ showSpeed ? t('timeline.menuTitleAnimation') : t('timeline.menuTitleTimeline') }}</h2>
        <button
          data-testid="timeline-menu-close"
          :aria-label="t('common.close')"
          class="rounded-lm-sm px-2 py-1 text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
        >
          ✕
        </button>
      </div>

      <div class="space-y-4 p-4 text-lm-body-sm">
        <label
          v-if="!hideLive"
          data-testid="live-refresh-toggle"
          class="flex min-h-lm-touch items-center gap-2"
        >
          <input
            type="checkbox"
            :checked="liveRefresh"
            @change="emit('set-live-refresh', ($event.target as HTMLInputElement).checked)"
          >
          <span>{{ t('timeline.followLive') }}</span>
        </label>

        <label class="flex items-center gap-2">
          <span class="w-32">{{ t('timeline.observations') }}</span>
          <select
            data-testid="pref-animation-frames"
            class="flex-1 rounded-lm-sm border border-lm-border bg-lm-surface px-2 py-1"
            :value="String(animationFrames)"
            @change="emit('setPref', { animationFrames: Number(($event.target as HTMLSelectElement).value) })"
          >
            <option value="6">6</option>
            <option value="12">12</option>
            <option value="24">24</option>
            <option value="48">48</option>
          </select>
        </label>

        <fieldset v-if="showSpeed" class="rounded-lm-md bg-lm-surface-muted p-3">
          <legend class="px-1 text-lm-text-muted">{{ t('timeline.speed') }}</legend>
          <label v-for="s in SPEEDS" :key="s" class="flex items-center gap-2">
            <input
              type="radio"
              name="timeline-menu-speed"
              :data-testid="`timeline-menu-speed-${s}`"
              :checked="speed === s"
              @change="emit('speed', s)"
            >
            <span>{{ s }}x</span>
          </label>
        </fieldset>
      </div>
    </form>
  </dialog>
</template>
