<script setup lang="ts">
// Estado del dato (D62): «En vivo · hace 2 min», «Datos retrasados», «Sin
// datos». Punto de color MÁS texto, siempre — el color por sí solo no dice
// nada a quien no lo distingue (WCAG 1.4.1), y el principio de honestidad del
// sistema de diseño es justamente que el estado se lea, no se adivine.
//
// `data-state` existe para los tests: afirmar el estado semántico y no la
// clase de color concreta, que es lo que hacía el spec viejo de
// FreshnessBadge (`bg-emerald-900`) y lo que ataba un test a una paleta.
withDefaults(
  defineProps<{
    state: 'live' | 'late' | 'alert' | 'archive'
    /** halo alrededor del punto: solo en 'live', donde comunica «latiendo» */
    pulse?: boolean
  }>(),
  { pulse: undefined },
)
</script>

<template>
  <span
    :data-state="state"
    class="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-lm-body-sm"
    :class="{
      'border-lm-live-soft bg-lm-live-soft text-lm-live': state === 'live',
      'border-lm-late-border bg-lm-late-soft text-lm-late': state === 'late',
      'border-lm-alert-soft bg-lm-alert-soft text-lm-alert': state === 'alert',
      'border-lm-border bg-lm-surface text-lm-text': state === 'archive',
    }"
  >
    <span
      aria-hidden="true"
      class="h-2 w-2 shrink-0 rounded-full"
      :class="{
        'bg-lm-live-dot': state === 'live',
        'bg-lm-late-dot': state === 'late',
        'bg-lm-alert-dot': state === 'alert',
        'bg-lm-icon-subtle': state === 'archive',
        'ring-4': pulse ?? state === 'live',
        'ring-lm-live-soft': (pulse ?? state === 'live') && state === 'live',
        'ring-lm-late-soft': (pulse ?? false) && state === 'late',
        'ring-lm-alert-soft': (pulse ?? false) && state === 'alert',
      }"
    />
    <slot />
  </span>
</template>
