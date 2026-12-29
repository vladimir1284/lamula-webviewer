<script setup lang="ts">
// Estado de lo que se está viendo: «En vivo», retrasado o «Archivo».
// Antigüedad del último barrido. La LÓGICA no cambia con el rediseño (D62):
// el umbral sigue siendo 30 minutos, el mismo que define qué es «En vivo» en
// toda la interfaz. Lo que cambia es la presentación: pasa a `LmStatusPill`,
// con punto + texto y tokens semánticos, en vez de las clases
// `bg-emerald-900` / `bg-red-900` de antes.
import { computed, onMounted, ref } from 'vue'
import { minutesSince, freshnessParts } from '~/utils/freshness'

const props = withDefaults(defineProps<{
  lastSeenAt: string
  /** observación en pantalla; null = todavía ninguna */
  shownAt?: string | null
  /** intervalo del archivo abierto: nunca es «En vivo», aunque acabe ahora */
  archived?: boolean
}>(), { shownAt: null, archived: false })

const STALE_MIN = 30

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

// La pestaña abierta en directo recibe barridos más nuevos que el
// `last_seen_at` con el que se cargó: manda el más reciente de los dos.
const newest = computed(() =>
  props.shownAt && props.shownAt > props.lastSeenAt ? props.shownAt : props.lastSeenAt)
/** Lo que se ve quedó atrás respecto a lo último del radar. Que el radar emita
 *  ahora no convierte en directo una imagen de ayer. Sin antigüedad: durante la
 *  reproducción cambiaría dos veces por segundo, y la hora está en la barra. */
const past = computed(() => props.archived
  || (props.shownAt !== null && minutesSince(props.shownAt) - minutesSince(newest.value) > STALE_MIN))
const minutes = computed(() => minutesSince(newest.value))
const stale = computed(() => minutes.value > STALE_MIN)
// El índice de plural es el valor ABSOLUTO: con el reloj adelantado los
// minutos salen negativos y vue-i18n elegiría mal la forma.
const label = computed(() => {
  const { unit, value } = freshnessParts(minutes.value)
  return t(`common.freshness.${unit}`, { n: value }, Math.abs(value))
})
</script>

<template>
  <LmStatusPill
    v-if="mounted && past"
    state="archive"
    data-testid="freshness-badge"
  >
    <span class="font-semibold">{{ t('timeline.archived') }}</span>
  </LmStatusPill>
  <LmStatusPill
    v-else-if="mounted"
    :state="stale ? 'late' : 'live'"
    data-testid="freshness-badge"
  >
    <span v-if="!stale" class="font-semibold">{{ t('timeline.live') }}</span>
    <span :class="stale ? '' : 'text-lm-text-muted'">{{ stale ? label : `· ${label}` }}</span>
  </LmStatusPill>
</template>
