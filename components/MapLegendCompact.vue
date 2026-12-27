<script setup lang="ts">
// Leyenda compacta (D62). Misma paleta y mismas marcas que `MapLegend`, en
// la mitad de alto: barra de 8 px y una sola fila de números.
//
// **No duplica matemática.** Los colores, los tramos y QUÉ marcas se dibujan
// salen de `legendGeometry()`, que sigue siendo la fuente única de pantalla y
// export (decisión 4 y D40). Lo único propio es la disposición: se reusan las
// `x` del espacio de 320 px y se reparte el alto a mano.
//
// Por qué no vale encoger `MapLegend` con CSS: su `viewBox` fija la relación
// de aspecto, así que bajar el alto a la mitad baja también el ancho a la
// mitad — la barra dejaría de cruzar la tarjeta. El alto hay que quitarlo del
// espacio sobrante entre la barra y los números, que es casi todo.
//
// La UNIDAD no se dibuja acá. En `MapLegend` vive en su propio renglón; con
// una sola fila de texto se monta encima de la última marca («80kg/m2» en la
// captura). La pone quien use el componente, donde le quepa.
import { computed } from 'vue'
import type { Palette } from '#shared/products'
import type { UnitsPref } from '../utils/units'
import { LEGEND_BASE_WIDTH, legendGeometry } from '../utils/export/legend-geometry'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    palette: Palette
    units?: UnitsPref
    /**
     * Números bajo la barra. La maqueta móvil no los lleva: ahí la barra va
     * acompañada de las PALABRAS («Ligera · Moderada · Fuerte»), que es lo
     * que entiende quien no lee radares, y las dos filas no caben.
     */
    showTicks?: boolean
  }>(),
  { units: 'imperial', showTicks: true },
)

/** Alto del `viewBox`: barra (7) + hueco (2) + números (11). Sin números, la
 *  barra es todo lo que hay. */
const BAR_H = 7
const LABEL_Y = 18
const LABEL_SIZE = 9
const viewH = computed(() => (props.showTicks ? 20 : BAR_H))

const g = computed(() => legendGeometry(props.palette, props.units, LEGEND_BASE_WIDTH))
const gradientStops = computed(() =>
  g.value.gradient.map(s => ({ offset: `${(s.offset * 100).toFixed(2)}%`, color: s.color })),
)
</script>

<template>
  <svg
    data-testid="legend-compact-bar"
    :viewBox="`0 0 ${LEGEND_BASE_WIDTH} ${viewH}`"
    class="w-full"
    role="img"
    :aria-label="t('map.legendAriaLabel', { unit: g.unitLabel })"
  >
    <defs v-if="g.mode === 'interpolated'">
      <linearGradient id="legend-compact-ramp" x1="0" y1="0" x2="1" y2="0">
        <stop v-for="(s, i) in gradientStops" :key="i" :offset="s.offset" :stop-color="s.color" />
      </linearGradient>
    </defs>

    <rect
      v-if="g.mode === 'interpolated'"
      :x="g.barX" y="0" :width="g.barW" :height="BAR_H"
      rx="2"
      fill="url(#legend-compact-ramp)"
    />
    <rect
      v-for="(r, i) in g.rects"
      :key="i"
      :x="r.x" y="0" :width="r.width" :height="BAR_H"
      :fill="r.color"
    />

    <text
      v-for="(tick, i) in (showTicks ? g.ticks.filter(x => x.showLabel) : [])"
      :key="`t-${i}`"
      :x="tick.x"
      :y="LABEL_Y"
      text-anchor="middle"
      :font-size="LABEL_SIZE"
      fill="currentColor"
    >{{ tick.label }}</text>

  </svg>
</template>
