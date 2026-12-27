<script setup lang="ts">
// Control segmentado (D62): tema, unidades, reloj. Dos o tres opciones
// excluyentes que caben a la vez en pantalla; con más opciones, un `<select>`.
//
// Patrón ARIA: `role="radiogroup"` con `role="radio"`, no una fila de botones
// con `aria-pressed`. Un segmentado es una elección entre alternativas
// mutuamente excluyentes, y eso es exactamente un grupo de radios: el lector
// de pantalla anuncia «2 de 3» y las flechas recorren el grupo.
//
// Tabulación: solo la opción activa es tabulable (`tabindex` rodante, el mismo
// patrón que DataModal.vue usa para sus pestañas desde D54). Las flechas se
// manejan aquí y se para la propagación, porque la página escucha flechas en
// `window` para saltar de volumen — la tecla es de quien tiene el foco.
import { ref } from 'vue'

const props = defineProps<{
  /** valor seleccionado; debe ser uno de `options[].value` */
  modelValue: string
  options: { value: string, label: string }[]
  /** nombre accesible del grupo */
  label: string
  /** cada opción recibe `${testidPrefix}-${value}` */
  testidPrefix?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const buttons = ref<HTMLButtonElement[]>([])

function move(delta: number) {
  const i = props.options.findIndex(o => o.value === props.modelValue)
  const next = props.options[(i + delta + props.options.length) % props.options.length]
  if (!next) return
  emit('update:modelValue', next.value)
  // el foco sigue a la selección, como exige el patrón de radiogroup
  buttons.value[props.options.indexOf(next)]?.focus()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') move(1)
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') move(-1)
  else return
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="label"
    class="inline-flex rounded-lm-md border border-lm-border bg-lm-surface-muted p-0.5"
    @keydown="onKeydown"
  >
    <button
      v-for="(option, i) in options"
      :key="option.value"
      ref="buttons"
      type="button"
      role="radio"
      :aria-checked="option.value === modelValue"
      :tabindex="option.value === modelValue ? 0 : -1"
      class="min-h-9 flex-1 whitespace-nowrap rounded-[calc(var(--lm-radius-md)-2px)] px-3 text-lm-body-sm font-medium transition-colors"
      :class="option.value === modelValue
        ? 'bg-lm-surface text-lm-text shadow-lm-float'
        : 'text-lm-text-muted hover:text-lm-text'"
      :data-index="i"
      :data-testid="testidPrefix ? `${testidPrefix}-${option.value}` : undefined"
      @click="emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
