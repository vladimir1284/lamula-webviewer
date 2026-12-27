<script setup lang="ts">
// Pastilla de lectura o de acción (D62). Sin estado: lo que se enciende y se
// apaga es LmToggleChip, que sí expone `aria-pressed`. Si no se le pasa
// `@click` renderiza un `<span>`: un `<button>` que no hace nada es ruido para
// un lector de pantalla y una parada de más al tabular.
withDefaults(
  defineProps<{
    /** 'md' = 36 px (fila de chips); 'sm' = 28 px (metadatos en línea) */
    size?: 'sm' | 'md'
    /** el chip es interactivo: se renderiza como <button> */
    interactive?: boolean
    label?: string
    disabled?: boolean
  }>(),
  { size: 'md', interactive: false, label: undefined, disabled: false },
)
</script>

<template>
  <component
    :is="interactive ? 'button' : 'span'"
    :type="interactive ? 'button' : undefined"
    :aria-label="label"
    :disabled="interactive ? disabled : undefined"
    class="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-lm-border bg-lm-surface-muted font-medium text-lm-text"
    :class="[
      size === 'md' ? 'h-9 px-3 text-lm-body-sm' : 'h-7 px-2.5 text-lm-label',
      interactive ? 'transition-colors hover:bg-lm-surface disabled:opacity-40' : '',
    ]"
  >
    <slot />
  </component>
</template>
