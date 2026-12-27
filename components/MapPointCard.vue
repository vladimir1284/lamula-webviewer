<script setup lang="ts">
// Tarjeta de «tocar el mapa» (D62).
//
// En táctil no hay cursor: el valor bajo el puntero, que en escritorio se lee
// de pasada, en un móvil no existe. Un toque fuera de una celda abre esta
// tarjeta con el dato de ese punto — valor, qué significa en palabras,
// dónde está y a qué distancia del radar — más el barrido, la elevación y el
// VCP, que antes vivían en el chip de identidad.
//
// Sustituye a la hoja del tiempo mientras está abierta: las dos ocupan el
// mismo sitio y compiten por el pulgar.
import { computed } from 'vue'
import type { RasterMeta } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import { colorForValue, productCategory } from '#shared/products'
import type { CursorSample } from '../utils/map/cursor'
import { bearingDeg, compassPoint, haversineM } from '#shared/geo/nearest'
import { convertRasterValue } from '../utils/units'
import type { UnitsPref } from '../utils/units'

const props = defineProps<{
  sample: CursorSample
  productDef: RasterProductDef | null
  raster: RasterMeta | null
  /** posición del radar, para la distancia y el rumbo */
  radar: { lat: number, lon: number } | null
  units: UnitsPref
  /** hora del barrido mostrado, ya formateada por la página */
  volTimeLabel: string | null
}>()

const emit = defineEmits<{
  close: []
  animate: []
  share: []
  vcpInfo: []
}>()

const { t } = useI18n()

/** Valor físico convertido a las unidades del usuario. */
const value = computed(() => {
  if (props.sample.value === null) return null
  return convertRasterValue(props.sample.value, props.productDef?.unit ?? '', props.units)
})

const category = computed(() => productCategory(props.productDef, props.sample.value))

/** Color del valor según la paleta del producto: el mismo que pinta el mapa. */
const swatch = computed(() => {
  if (props.sample.rangeFolded) return props.productDef?.palette.rangeFoldedColor ?? null
  if (props.sample.value === null || !props.productDef) return null
  const rgb = colorForValue(props.productDef.palette, props.sample.value)
  return rgb ? `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})` : null
})

/**
 * Texto negro o blanco sobre el color del valor. La paleta del radar recorre
 * casi todo el espectro, así que un color fijo falla en la mitad de la escala;
 * se decide con la luminancia relativa de sRGB (WCAG).
 */
const swatchInk = computed(() => {
  if (!props.sample.rangeFolded && props.sample.value !== null && props.productDef) {
    const rgb = colorForValue(props.productDef.palette, props.sample.value)
    if (rgb) {
      const lin = (c: number) => {
        const v = c / 255
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      }
      const l = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])
      return l > 0.4 ? '#000000' : '#ffffff'
    }
  }
  return '#ffffff'
})

const latLon = computed(() =>
  `${props.sample.lat.toFixed(2)}° ${props.sample.lat >= 0 ? 'N' : 'S'} · ${Math.abs(props.sample.lon).toFixed(2)}° ${props.sample.lon >= 0 ? 'E' : 'W'}`,
)

/** Distancia y rumbo al radar; null si no se sabe dónde está el radar. */
const fromRadar = computed(() => {
  if (!props.radar) return null
  const km = haversineM(props.radar, props.sample) / 1000
  const point = compassPoint(bearingDeg(props.radar, props.sample))
  return { km: Math.round(km), point }
})
</script>

<template>
  <div
    data-testid="map-point-card"
    role="dialog"
    :aria-label="t('map.point.title')"
    class="rounded-t-lm-sheet border-t border-lm-border bg-lm-surface px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 shadow-lm-sheet md:px-6"
  >
    <div class="mx-auto mb-2 h-1 w-9 rounded-full bg-lm-border md:hidden" aria-hidden="true" />

    <div class="flex items-start gap-3">
      <span
        class="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-lm-md border border-lm-border"
        :style="swatch ? { backgroundColor: swatch, color: swatchInk, borderColor: 'transparent' } : undefined"
        aria-hidden="true"
      >
        <span v-if="sample.rangeFolded" class="text-lm-body font-bold">RF</span>
        <span v-else-if="value" class="flex flex-col items-center leading-none">
          <span class="text-[20px] font-bold tabular-nums">{{ value.value.toFixed(0) }}</span>
          <span class="mt-0.5 text-[10px] font-semibold">{{ value.unit }}</span>
        </span>
        <span v-else class="text-lm-body text-lm-text-muted">—</span>
      </span>

      <div class="min-w-0 flex-1">
        <p data-testid="map-point-category" class="text-lg font-bold text-lm-text">
          <template v-if="sample.rangeFolded">{{ t('map.point.rangeFolded') }}</template>
          <template v-else-if="category">{{ t(`map.intensity.${category}`) }}</template>
          <template v-else-if="value">{{ value.value.toFixed(1) }} {{ value.unit }}</template>
          <template v-else>{{ t('map.point.noData') }}</template>
        </p>
        <p class="text-lm-body-sm text-lm-text-muted">
          <span data-testid="map-point-latlon">{{ latLon }}</span>
          <template v-if="fromRadar">
            · {{ t('map.point.fromRadar', { km: fromRadar.km, dir: t(`map.compass.${fromRadar.point}`) }) }}
          </template>
        </p>
      </div>

      <LmIconButton
        :label="t('common.close')"
        size="sheet"
        data-testid="map-point-close"
        @click="emit('close')"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </LmIconButton>
    </div>

    <dl class="mt-3 grid grid-cols-3 gap-2">
      <div class="rounded-lm-md bg-lm-surface-muted px-2.5 py-1.5">
        <dt class="text-lm-caption text-lm-text-muted">{{ t('map.point.sweep') }}</dt>
        <dd class="truncate font-mono text-lm-body-sm text-lm-text">{{ volTimeLabel ?? '—' }}</dd>
      </div>
      <div class="rounded-lm-md bg-lm-surface-muted px-2.5 py-1.5">
        <dt class="text-lm-caption text-lm-text-muted">{{ t('map.point.elevation') }}</dt>
        <dd class="font-mono text-lm-body-sm text-lm-text">{{ raster?.el_angle != null ? `${raster.el_angle}°` : '—' }}</dd>
      </div>
      <button
        type="button"
        data-testid="map-point-vcp"
        class="rounded-lm-md bg-lm-surface-muted px-2.5 py-1.5 text-left"
        :disabled="raster?.vcp == null"
        @click="emit('vcpInfo')"
      >
        <span class="flex items-center gap-1 text-lm-caption text-lm-text-muted">
          {{ t('map.point.vcp') }}
          <span v-if="raster?.vcp != null" aria-hidden="true" class="text-lm-accent">ⓘ</span>
        </span>
        <span class="block font-mono text-lm-body-sm text-lm-text">{{ raster?.vcp ?? '—' }}</span>
      </button>
    </dl>

    <div class="mt-3 flex gap-2">
      <button
        type="button"
        data-testid="map-point-animate"
        class="flex h-12 flex-1 items-center justify-center gap-2 rounded-lm-lg bg-lm-primary px-4 text-lm-body font-semibold text-lm-on-primary"
        @click="emit('animate')"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
        {{ t('map.point.animateHere') }}
      </button>
      <button
        type="button"
        data-testid="map-point-share"
        class="flex h-12 items-center justify-center gap-2 rounded-lm-lg border border-lm-border bg-lm-surface-muted px-4 text-lm-body text-lm-text"
        @click="emit('share')"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v12M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
        {{ t('map.point.share') }}
      </button>
    </div>
  </div>
</template>
