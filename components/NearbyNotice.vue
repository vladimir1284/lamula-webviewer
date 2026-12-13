<script setup lang="ts">
// Aviso de que el radar lo eligió la cercanía (D62). Aparece unos segundos
// sobre la hoja inferior y ofrece cambiarlo.
//
// `role="status"` y no `alert`: es información, no un problema — un lector de
// pantalla lo anuncia cuando termine lo que esté diciendo, sin interrumpir.
defineProps<{ siteId: string }>()

const emit = defineEmits<{ change: [] }>()

const { t } = useI18n()
</script>

<template>
  <div
    data-testid="nearby-notice"
    role="status"
    class="pointer-events-auto mx-3 mb-2 flex items-center gap-2 rounded-lm-lg bg-lm-inverse px-3 py-2 text-lm-on-inverse shadow-lm-float"
  >
    <svg class="shrink-0 text-lm-accent" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
    <p class="min-w-0 flex-1 truncate text-lm-body-sm">
      {{ t('map.nearby.title', { site: siteId }) }}
    </p>
    <button
      type="button"
      data-testid="nearby-notice-change"
      class="shrink-0 rounded-lm-md bg-lm-on-inverse/15 px-3 py-1.5 text-lm-body-sm font-semibold"
      @click="emit('change')"
    >
      {{ t('map.nearby.change') }}
    </button>
  </div>
</template>
