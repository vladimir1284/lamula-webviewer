<script setup lang="ts">
// Antigüedad del último barrido. La LÓGICA no cambia con el rediseño (D62):
// el umbral sigue siendo 30 minutos, el mismo que define qué es «En vivo» en
// toda la interfaz. Lo que cambia es la presentación: pasa a `LmStatusPill`,
// con punto + texto y tokens semánticos, en vez de las clases
// `bg-emerald-900` / `bg-red-900` de antes.
import { computed, onMounted, ref } from 'vue'
import { minutesSince, freshnessParts } from '~/utils/freshness'

const props = withDefaults(defineProps<{
  lastSeenAt: string
  /** el panel de escritorio monta una SEGUNDA insignia (D62/F3) y dos nodos
   *  con el mismo testid rompen el modo estricto de Playwright */
  testid?: string
  /** en vivo, solo «En vivo»: en la fila de marca del panel de escritorio la
   *  antigüedad no cabe y tiraba la insignia a otro renglón. Queda en el
   *  `title`; con el dato retrasado la antigüedad se muestra siempre. */
  compact?: boolean
}>(), { testid: 'freshness-badge', compact: false })

const { t } = useI18n()

/**
 * La antigüedad se calcula SOLO en cliente. El servidor y el navegador tienen
 * relojes distintos: con unos minutos de desfase, SSR y cliente deciden cosas
 * distintas sobre el umbral de 30 min, y Vue conserva las clases del servidor
 * aunque el texto se actualice — queda una pastilla ámbar que dice «En vivo».
 * Se vio al capturar la tarjeta OG con el reloj del navegador falseado, pero
 * el usuario con el reloj adelantado lo sufre igual.
 *
 * Mientras no haya montado no se dibuja nada: una insignia ausente durante un
 * fotograma es mejor que una insignia que miente.
 */
const mounted = ref(false)
onMounted(() => { mounted.value = true })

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
    v-if="mounted"
    :state="stale ? 'late' : 'live'"
    :data-testid="props.testid"
    :title="compact ? label : undefined"
  >
    <span v-if="!stale" class="font-semibold">{{ t('timeline.live') }}</span>
    <span v-if="stale || !compact" :class="stale ? '' : 'text-lm-text-muted'">{{ stale ? label : `· ${label}` }}</span>
  </LmStatusPill>
</template>
