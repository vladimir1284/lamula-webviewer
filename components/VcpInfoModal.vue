<script setup lang="ts">
// Modal de ayuda sobre el VCP activo, abierto desde RadarProductChip.vue.
// Mismo patrón sin librería que PrefsDialog (<dialog> nativo).
import { computed, ref } from 'vue'
import { VCP_SOURCE_URL, vcpInfo } from '#shared/vcp'

const { t, te } = useI18n()

const props = defineProps<{
  vcp: number | null
}>()

const dialog = ref<HTMLDialogElement>()
const info = computed(() => vcpInfo(props.vcp))

/** Campo del catálogo de VCP traducido, con el texto del catálogo como
 *  respaldo: un VCP nuevo sin traducir muestra su español, no la clave. */
function vcpField(code: number, field: 'name' | 'group' | 'description', fallback: string): string {
  const key = `vcp.catalog.${code}.${field}`
  return te(key) ? t(key) : fallback
}

defineExpose({
  open: () => dialog.value?.showModal(),
})
</script>

<template>
  <dialog
    ref="dialog"
    data-testid="vcp-info-modal"
    aria-labelledby="vcp-info-title"
    class="w-96 max-w-[95vw] rounded-lm-panel border border-lm-border bg-lm-surface p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)]"
  >
    <div class="flex items-center justify-between border-b border-lm-border px-4 py-2">
      <h2 id="vcp-info-title" class="text-sm font-bold">
        VCP {{ vcp }}<template v-if="info"> — {{ vcpField(info.code, 'name', info.name) }}</template>
      </h2>
      <button
        data-testid="vcp-info-close"
        :aria-label="t('common.close')"
        class="rounded-lm-sm px-2 py-1 text-lm-text-muted hover:bg-lm-surface-muted hover:text-lm-text"
        @click="dialog?.close()"
      >
        ✕
      </button>
    </div>

    <div class="space-y-3 p-4 text-sm">
      <template v-if="info">
        <dl class="grid grid-cols-2 gap-1 rounded-lm-sm bg-lm-surface-muted p-2 text-xs">
          <dt class="text-lm-text-muted">{{ t('vcp.group') }}</dt>
          <dd class="font-mono">{{ vcpField(info.code, 'group', info.group) }}</dd>
          <dt class="text-lm-text-muted">{{ t('vcp.elevations') }}</dt>
          <dd class="font-mono">{{ info.elevations }}</dd>
          <dt class="text-lm-text-muted">{{ t('vcp.scanDuration') }}</dt>
          <dd class="font-mono">{{ info.scanMinutes }} min</dd>
        </dl>
        <p>{{ vcpField(info.code, 'description', info.description) }}</p>
      </template>
      <p v-else data-testid="vcp-info-unknown" class="rounded-lm-sm bg-lm-late-soft p-3 text-lm-late">
        {{ t('vcp.unknown', { vcp }) }}
      </p>

      <p class="text-xs text-lm-text-muted">
        {{ t('vcp.source') }}
        <a :href="VCP_SOURCE_URL" target="_blank" rel="noopener" class="text-lm-accent hover:underline">
          {{ t('vcp.sourceLink') }}
        </a>
      </p>
    </div>
  </dialog>
</template>
