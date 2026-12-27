<script setup lang="ts">
// Tarjeta de leyenda de escritorio (D62), abajo a la izquierda. En móvil la
// leyenda va dentro de la hoja del tiempo, donde el pulgar ya está mirando.
//
// La geometría de la barra NO se toca: sale de `legendGeometry()` a través de
// `MapLegendCompact`, que es la misma fuente única de pantalla y export (D40)
// con otra disposición. Esto solo la enmarca, le pone título y añade las
// palabras.
//
// La fila de «ambigüedad de rango» se dibuja acá y no en el SVG: la versión
// compacta no la trae, y en la tarjeta cabe en la misma línea que el título
// sin gastar un renglón propio.
//
// El alto está CLAVADO a 60 px: la barra de tiempo, a su derecha en la misma
// banda, tiene que medir lo mismo, y su contenido no da el mismo número por
// casualidad. Un e2e compara los dos.
import { computed } from 'vue'
import type { Palette } from '#shared/products'
import type { UnitsPref } from '../utils/units'
import { rasterUnitLabel } from '../utils/units'

const props = withDefaults(defineProps<{
  palette: Palette
  units?: UnitsPref
  /** true solo para productos de reflectividad: añade las palabras */
  withWords?: boolean
  /** nombre del producto, como título de la tarjeta */
  title: string
  /** oculta: queda un botón con una paleta de pintor en su sitio */
  collapsed?: boolean
}>(), { units: 'imperial', withWords: false, collapsed: false })

const emit = defineEmits<{ toggle: [] }>()

const { t } = useI18n()

const unitLabel = computed(() => rasterUnitLabel(props.palette.unit, props.units))

const WORDS = ['light', 'moderate', 'strong', 'hail'] as const
</script>

<template>
  <button
    v-if="collapsed"
    type="button"
    data-testid="legend-show"
    :aria-label="t('map.legend.show')"
    :title="t('map.legend.show')"
    class="pointer-events-auto absolute bottom-2 left-5 z-20 hidden h-10 w-10 place-items-center rounded-lm-xl border border-lm-border bg-lm-surface text-lm-text shadow-lm-float hover:bg-lm-surface-muted md:grid"
    @click="emit('toggle')"
  >
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0 0 20c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1a1.6 1.6 0 0 1 1.6-1.7h2A5.6 5.6 0 0 0 22 10.8C22 5.9 17.5 2 12 2Z" />
      <circle cx="13.5" cy="6.5" r="1" fill="currentColor" /><circle cx="17.5" cy="10.5" r="1" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r="1" fill="currentColor" /><circle cx="6.5" cy="12.5" r="1" fill="currentColor" />
    </svg>
  </button>

  <div
    v-else
    data-testid="legend-card"
    class="pointer-events-auto absolute bottom-2 left-5 z-20 hidden h-[60px] w-[360px] flex-col justify-center rounded-lm-panel border border-lm-border bg-lm-surface px-3 shadow-lm-float md:flex"
  >
    <!-- Montado sobre la esquina: dentro no hay renglón libre en 60 px. -->
    <button
      type="button"
      data-testid="legend-hide"
      :aria-label="t('map.legend.hide')"
      :title="t('map.legend.hide')"
      class="absolute -right-2.5 -top-2.5 grid h-6 w-6 place-items-center rounded-full border border-lm-border bg-lm-surface text-lm-text-muted shadow-lm-float hover:bg-lm-surface-muted hover:text-lm-text"
      @click="emit('toggle')"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>

    <!-- Título y «RF» en la MISMA línea: sin repetir la unidad, que la
         imprime ya la barra al final. -->
    <p class="flex items-center gap-2 text-lm-caption leading-tight text-lm-text-muted">
      <span class="min-w-0 flex-1 truncate font-semibold text-lm-text">{{ title }}</span>
      <!-- La unidad vive acá y no en la barra: con una sola fila de números
           se monta encima de la última marca. -->
      <span class="shrink-0">{{ unitLabel }}</span>
      <template v-if="palette.rangeFoldedColor">
        <span
          class="h-2.5 w-2.5 shrink-0 rounded-[2px]"
          :style="{ backgroundColor: palette.rangeFoldedColor }"
          aria-hidden="true"
        />
        <span class="shrink-0">{{ t('map.point.rangeFolded') }}</span>
      </template>
    </p>

    <MapLegendCompact :palette="palette" :units="units" class="text-lm-text-muted" />

    <p v-if="withWords" class="flex justify-between px-1 text-lm-caption leading-none text-lm-text-muted">
      <span v-for="w in WORDS" :key="w">{{ t(`map.intensity.${w}`) }}</span>
    </p>

  </div>
</template>
