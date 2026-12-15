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
}>(), { units: 'imperial', withWords: false })

const { t } = useI18n()

const unitLabel = computed(() => rasterUnitLabel(props.palette.unit, props.units))

const WORDS = ['light', 'moderate', 'strong', 'hail'] as const
</script>

<template>
  <div
    data-testid="legend-card"
    class="pointer-events-auto absolute bottom-2 left-5 z-20 hidden h-[60px] w-[360px] flex-col justify-center rounded-lm-panel border border-lm-border bg-lm-surface px-3 shadow-lm-float md:flex"
  >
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
