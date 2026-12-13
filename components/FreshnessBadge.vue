<script setup lang="ts">
// Antigüedad del último barrido. La LÓGICA no cambia con el rediseño (D62):
// el umbral sigue siendo 30 minutos, el mismo que define qué es «En vivo» en
// toda la interfaz. Lo que cambia es la presentación: pasa a `LmStatusPill`,
// con punto + texto y tokens semánticos, en vez de las clases
// `bg-emerald-900` / `bg-red-900` de antes.
import { computed } from 'vue'
import { minutesSince, freshnessParts } from '~/utils/freshness'

const props = withDefaults(defineProps<{
  lastSeenAt: string
  /** el panel de escritorio monta una SEGUNDA insignia (D62/F3) y dos nodos
   *  con el mismo testid rompen el modo estricto de Playwright */
  testid?: string
}>(), { testid: 'freshness-badge' })

const { t } = useI18n()

const minutes = computed(() => minutesSince(props.lastSeenAt))
const stale = computed(() => minutes.value > 30)
// El índice de plural es el valor ABSOLUTO: con el reloj adelantado los
// minutos salen negativos y vue-i18n elegiría mal la forma.
const label = computed(() => {
  const { unit, value } = freshnessParts(minutes.value)
  return t(`common.freshness.${unit}`, { n: value }, Math.abs(value))
})
</script>

<template>
  <LmStatusPill
    :state="stale ? 'late' : 'live'"
    :data-testid="props.testid"
    class="ml-2"
  >
    <span v-if="!stale" class="font-semibold">{{ t('timeline.live') }}</span>
    <span :class="stale ? '' : 'text-lm-text-muted'">{{ stale ? label : `· ${label}` }}</span>
  </LmStatusPill>
</template>
