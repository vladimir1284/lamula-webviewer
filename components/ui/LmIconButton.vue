<script setup lang="ts">
// Botón de solo icono del sistema de diseño (D62).
//
// Dos tamaños, y la diferencia no es cosmética: `float` es el botón redondo
// que vive SOBRE el mapa, donde el dedo es el puntero y D55/D56 exigen 44 px;
// `bar` es el cuadrado de 40 px de las barras de escritorio, donde el puntero
// es el ratón y 44 px solo roban sitio. Un tercer tamaño `sheet` cubre el ✕ de
// las hojas, que es táctil (44) pero cuadrado.
//
// `aria-label` es obligatorio en el tipo: un botón sin texto y sin etiqueta no
// tiene nombre accesible, y el repo ya tuvo que arreglar eso una vez (D54).
withDefaults(
  defineProps<{
    label: string
    size?: 'float' | 'bar' | 'sheet'
    /** estado encendido: pinta el acento y expone aria-pressed */
    pressed?: boolean
    disabled?: boolean
    /** marca el control que despliega un panel (aria-expanded) */
    expanded?: boolean
    controls?: string
  }>(),
  { size: 'float', pressed: undefined, disabled: false, expanded: undefined, controls: undefined },
)
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :aria-pressed="pressed"
    :aria-expanded="expanded"
    :aria-controls="controls"
    :disabled="disabled"
    class="grid shrink-0 place-items-center border transition-colors disabled:opacity-40"
    :class="[
      size === 'float'
        ? 'h-11 w-11 rounded-full shadow-lm-float'
        : size === 'sheet'
          ? 'h-11 w-11 rounded-lm-md'
          : 'h-10 w-10 rounded-lm-md',
      pressed
        ? 'border-lm-accent bg-lm-accent text-lm-on-accent'
        : 'border-lm-border bg-lm-surface text-lm-text hover:bg-lm-surface-muted',
    ]"
  >
    <slot />
  </button>
</template>
