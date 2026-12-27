<script setup lang="ts">
// Zoom y «mi ubicación», abajo a la derecha (D62).
//
// Los controles de OL vienen desactivados desde F2 del plan original
// (`defaultControls({ zoom: false })`): el mapa es la pantalla entera y su
// botonera por defecto no sigue el sistema de diseño. Estos hablan con el
// mapa por el `MapViewHandle` que expone, no con `ol/Map` directamente.
import { ref } from 'vue'
import type { MapViewHandle } from '../utils/map/view-handle'

const props = defineProps<{
  handle: MapViewHandle | null
  /** se corre a la izquierda cuando el panel de capas está abierto */
  shifted?: boolean
}>()

const { t } = useI18n()

/** true mientras se espera al GPS: el botón no debe parecer muerto. */
const locating = ref(false)

async function locate() {
  if (!props.handle || locating.value) return
  locating.value = true
  try {
    await props.handle.centerOnUser()
  }
  finally {
    locating.value = false
  }
}
</script>

<template>
  <div
    data-testid="map-zoom-controls"
    class="pointer-events-auto absolute bottom-[8.5rem] z-20 hidden flex-col gap-1 transition-[right] md:flex"
    :class="shifted ? 'right-[23rem]' : 'right-5'"
  >
    <LmIconButton
      :label="t('map.toolbar.zoomIn')"
      size="bar"
      data-testid="zoom-in"
      class="h-10 w-10"
      @click="handle?.zoomBy(1)"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </LmIconButton>
    <LmIconButton
      :label="t('map.toolbar.zoomOut')"
      size="bar"
      data-testid="zoom-out"
      class="h-10 w-10"
      @click="handle?.zoomBy(-1)"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
    </LmIconButton>
    <LmIconButton
      :label="t('map.toolbar.myLocation')"
      size="bar"
      data-testid="my-location"
      class="h-10 w-10"
      :disabled="locating"
      @click="locate"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke-linecap="round" />
      </svg>
    </LmIconButton>
  </div>
</template>
