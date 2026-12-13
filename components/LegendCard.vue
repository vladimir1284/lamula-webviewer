<script setup lang="ts">
// Tarjeta de leyenda de escritorio (D62), abajo a la izquierda. En móvil la
// leyenda va dentro de la hoja del tiempo, donde el pulgar ya está mirando.
//
// La geometría de la barra NO se toca: sale de `legendGeometry()` a través de
// `MapLegend`, que es la fuente única de pantalla y export (D40). Esto solo
// la enmarca, le pone título y añade las palabras. La fila de «ambigüedad de
// rango» la pinta ya `MapLegend` — duplicarla era el primer intento, y se
// veía en la captura.
import type { Palette } from '#shared/products'
import type { UnitsPref } from '../utils/units'

withDefaults(defineProps<{
  palette: Palette
  units?: UnitsPref
  /** true solo para productos de reflectividad: añade las palabras */
  withWords?: boolean
  /** nombre del producto, como título de la tarjeta */
  title: string
}>(), { units: 'imperial', withWords: false })

const { t } = useI18n()

const WORDS = ['light', 'moderate', 'strong', 'hail'] as const
</script>

<template>
  <div
    data-testid="legend-card"
    class="pointer-events-auto absolute bottom-5 left-5 z-20 hidden w-[360px] rounded-lm-panel border border-lm-border bg-lm-surface p-3 shadow-lm-float md:block"
  >
    <p class="mb-1 flex items-baseline justify-between gap-2">
      <span class="truncate text-lm-body-sm font-semibold text-lm-text">{{ title }}</span>
      <span class="shrink-0 text-lm-caption text-lm-text-muted">{{ palette.unit }}</span>
    </p>

    <MapLegend :palette="palette" :units="units" />

    <p v-if="withWords" class="mt-2 flex justify-between px-1 text-lm-caption text-lm-text-muted">
      <span v-for="w in WORDS" :key="w">{{ t(`map.intensity.${w}`) }}</span>
    </p>

  </div>
</template>
