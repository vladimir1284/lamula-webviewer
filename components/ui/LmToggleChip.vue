<script setup lang="ts">
// Pastilla que se enciende y se apaga (D62): las «referencias» del menú de
// capas (costa, anillos, fronteras, ríos, radiales, retícula).
//
// `aria-pressed` y no una casilla escondida: el control ES el botón, no hay
// formulario detrás, y `aria-pressed` es lo que un lector de pantalla anuncia
// como «activado / desactivado» sin inventar un `<input>` invisible.
//
// Encendido = fondo `lm-accent-soft` + borde `lm-accent` + texto `lm-accent`.
// El color no va solo: el estado también cambia el borde, que es lo que se ve
// con un monitor en blanco y negro o con daltonismo (WCAG 1.4.1).
withDefaults(
  defineProps<{
    pressed: boolean
    disabled?: boolean
  }>(),
  { disabled: false },
)

defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    type="button"
    :aria-pressed="pressed"
    :disabled="disabled"
    class="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-lm-body-sm font-medium transition-colors disabled:opacity-40"
    :class="pressed
      ? 'border-lm-accent bg-lm-accent-soft text-lm-accent'
      : 'border-lm-border bg-lm-surface-muted text-lm-text hover:bg-lm-surface'"
    @click="$emit('toggle')"
  >
    <slot />
  </button>
</template>
