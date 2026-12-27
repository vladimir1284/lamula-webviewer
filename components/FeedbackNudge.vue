<script setup lang="ts">
const { t } = useI18n()

const emit = defineEmits<{
  open: []
  later: []
  never: []
}>()
</script>

<template>
  <div
    data-testid="feedback-nudge"
    class="pointer-events-auto absolute bottom-28 right-4 z-30 w-72 rounded-xl border border-lm-border bg-lm-surface p-4 text-lm-text shadow-xl backdrop-blur md:right-8"
  >
    <div class="flex items-start justify-between gap-2">
      <h3 class="text-xs font-bold text-lm-accent uppercase tracking-wider">
        {{ t('feedback.nudge.title') }}
      </h3>
      <button
        type="button"
        class="text-lm-text-muted hover:text-lm-text"
        @click="emit('later')"
      >
        ✕
      </button>
    </div>

    <p class="mt-1 text-xs text-lm-text">
      {{ t('feedback.nudge.body') }}
    </p>

    <div class="mt-3 flex items-center gap-2">
      <button
        type="button"
        data-testid="nudge-action-open"
        class="rounded-lm-sm bg-lm-accent px-3 py-1.5 text-xs font-bold text-lm-on-accent hover:brightness-110"
        @click="emit('open')"
      >
        {{ t('feedback.nudge.open') }}
      </button>

      <button
        type="button"
        data-testid="nudge-action-later"
        class="rounded-lm-sm border border-lm-border px-2.5 py-1.5 text-xs text-lm-text hover:bg-lm-surface-muted"
        @click="emit('later')"
      >
        {{ t('feedback.nudge.later') }}
      </button>

      <button
        type="button"
        data-testid="nudge-action-never"
        class="text-xs text-lm-text-muted hover:underline"
        @click="emit('never')"
      >
        {{ t('feedback.nudge.never') }}
      </button>
    </div>
  </div>
</template>
