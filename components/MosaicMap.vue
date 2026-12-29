<script setup lang="ts">
// Mapa del mosaico multi-radar (D43/P4). Hermano reducido de RadarMap.vue:
// mismo patrón de fondo OSM + raster WebGL desde un COG de R2. Desde D49
// monta también satélite (zIndex 3), viento (15) y rayos (19) con las
// MISMAS clases de capa que RadarMap.vue — lo que sigue fuera a propósito
// es VWP/meso/trayectorias y anotaciones (ver machines/mosaic-viewer.ts);
// el export de imagen y animación SÍ existe desde D61 (`MapCaptureHandle`
// expuesto al final del fichero, mismo contrato que RadarMap.vue). Modo dual como RadarMap.vue (P4.1): `raster`
// estático, o `frames` + `activeFrame` sobre el pool de animación. El pool
// resuelve la proyección POR FRAME (`registerDomainProjection(f.proj4)`),
// que es lo que el mosaico necesita: la geometría es por fila — añadir un
// radar recalcula la malla (D43) — y una ventana puede cruzar ese recálculo.
//
// Capa propia (zIndex 10, igual que la máscara de cobertura de un solo
// radar en RadarMap.vue): máscara de opacidad que oscurece todo el mapa
// salvo los círculos de los radares que aportaron al slot mostrado (D46) —
// mismo criterio que RadarMap: sin dato ⇒ oscuro. Marcador+label (zIndex 11)
// solo para los contribuyentes; los ausentes no llevan marca.
import Map from 'ol/Map'
import { defaults as defaultControls } from 'ol/control'
import { defaults as defaultInteractions } from 'ol/interaction'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import WebGLTileLayer from 'ol/layer/WebGLTile'
import { fromLonLat, toLonLat } from 'ol/proj'
import GeoTIFF from 'ol/source/GeoTIFF'
import type TileSource from 'ol/source/Tile'
import VectorSource from 'ol/source/Vector'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import 'ol/ol.css'
import type { BaseMapId } from '#shared/basemaps'
import { effectiveMapTone } from '#shared/basemaps'
import { overlayTheme } from '#shared/overlay-theme'
import type { MosaicRasterMeta, Phenomenon, WindGridFile } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import type { CursorSample } from '../utils/map/cursor'
import { sampleFromLevel } from '../utils/map/cursor'
import { createBaseMapSources } from '../utils/map/base-layers'
import { getCogBlob } from '../utils/map/cog-cache'
import type { CoverageSite } from '../utils/map/coverage-rings-layer'
import { buildCoverageCenterFeatures, coverageCenterStyle } from '../utils/map/coverage-rings-layer'
import { buildMaskCircles, CoverageMaskLayer } from '../utils/map/coverage-mask-layer'
import { FramePool } from '../utils/map/frame-pool'
import { registerDomainProjection } from '../utils/map/projection'
import { rasterStyle } from '../utils/map/raster-style'
import { buildMosaicCellFeatures, mosaicCellStyle } from '../utils/map/mosaic-cells-layer'
import { createSatelliteLayer, setSatelliteTime, setSatelliteVariant, type SatVariant } from '../utils/map/satellite-layer'
import { WindParticleLayer } from '../utils/map/wind-layer'
import { LightningLayer } from '../utils/map/lightning-layer'
import type { NormalizedStrike } from '../utils/overlay/lightning-join'
import type { MapCaptureHandle } from '../utils/export/types'
import type { MapViewHandle } from '../utils/map/view-handle'
import { GEOLOCATION_TIMEOUT_MS } from '../utils/map/view-handle'

const props = withDefaults(defineProps<{
  raster: MosaicRasterMeta | null
  productDef: RasterProductDef | null
  opacity: number
  baseMap?: BaseMapId
  sites: CoverageSite[]
  radiusM: number
  contributing: string[]
  showCoverage?: boolean
  /** celdas multi-radar del slot mostrado (P5/D45), sin deduplicar entre sitios */
  cells?: Phenomenon[]
  selectedCell?: string | null
  /** capa GOES de fondo (D49) — WMS global, no depende del dominio */
  satEnabled?: boolean
  satVariant?: SatVariant
  satOpacity?: number
  /** campo u/v YA UNIDO de los sitios del dominio (D49); null = capa limpia */
  windGrid?: WindGridFile | null
  /** descargas de la ventana del slot, unidas entre sitios; null = capa limpia */
  lightningStrikes?: NormalizedStrike[] | null
  /** ventana de frames del pool de animación (P4.1); null/vacío = modo estático */
  frames?: MosaicRasterMeta[] | null
  activeFrame?: number
  animPlaying?: boolean
}>(), {
  baseMap: 'osm',
  showCoverage: true,
  cells: () => [],
  selectedCell: null,
  satEnabled: false,
  satVariant: 'ir',
  satOpacity: 0.6,
  windGrid: null,
  lightningStrikes: null,
  frames: null,
  activeFrame: 0,
  animPlaying: false,
})

const emit = defineEmits<{
  cursor: [sample: CursorSample | null]
  rasterError: [message: string]
  selectCell: [cellId: string | null]
  frameReady: [index: number]
  frameError: [index: number, message: string]
  moveEnd: []
}>()

const { t } = useI18n()

const container = ref<HTMLDivElement>()
let resizeObserver: ResizeObserver | undefined
let map: Map | undefined
let baseLayer: TileLayer<TileSource> | undefined
let labelsLayer: TileLayer<TileSource> | undefined
let coverageMaskLayer: CoverageMaskLayer | undefined

function applyTheme(): void {
  coverageMaskLayer?.setFill(theme.value.maskFill)
  windLayer?.setStroke(theme.value.windStroke)
  coverageCenterLayer?.changed()
  cellsLayer?.changed()
}

// tema de overlays según el tono efectivo del fondo (#20): el satélite oscurece
const theme = computed(() => overlayTheme(effectiveMapTone(props.baseMap, props.satEnabled)))
let coverageCenterLayer: VectorLayer<VectorSource> | undefined
let cellsLayer: VectorLayer<VectorSource> | undefined
let satelliteLayer: ReturnType<typeof createSatelliteLayer> | undefined
let windLayer: WindParticleLayer | undefined
let lightningLayer: LightningLayer | undefined
let rasterLayer: WebGLTileLayer | undefined
let pool: FramePool<MosaicRasterMeta> | undefined // modo animación (P4.1)
let rasterRequestId = 0

const animationMode = () => Array.isArray(props.frames) && props.frames.length > 0

/** fila mostrada: frame activo en animación, `raster` en modo estático */
function activeMeta(): MosaicRasterMeta | null {
  return (animationMode() ? props.frames?.[props.activeFrame] : props.raster) ?? null
}

// Filtro de origen del 'moveend' — mismo problema y misma solución que en
// RadarMap.vue (D41): OL emite moveend al asentar su propio render, y
// animationMachine lo lee como pan/zoom del usuario y pausa el playback
// recién arrancado. Ver el comentario largo de allá.
let userGesture = false
let moveFromUser = false
function markUserGesture() {
  userGesture = true
}
function resetMoveOrigin() {
  userGesture = false
  moveFromUser = false
}
const coverageCenterSource = new VectorSource()
const cellsSource = new VectorSource()

const rasterLoaded = ref('none')

function domainCenter(): [number, number] {
  if (props.sites.length === 0) return [0, 0]
  const lon = props.sites.reduce((sum, s) => sum + s.lon, 0) / props.sites.length
  const lat = props.sites.reduce((sum, s) => sum + s.lat, 0) / props.sites.length
  return [lon, lat]
}

function updateCoverage() {
  // en animación la cobertura la manda el FRAME (contributing viaja dentro de
  // la fila, sin red): qué radares aportaron cambia de slot a slot y una
  // máscara congelada mentiría sobre el frame visible.
  const meta = animationMode() ? activeMeta() : null
  const contributingSet = new Set(meta ? meta.contributing.map(c => c.site) : props.contributing)
  coverageMaskLayer?.setCircles(buildMaskCircles(props.sites, props.radiusM, contributingSet))
  coverageCenterSource.clear()
  const contributingSites = props.sites.filter(site => contributingSet.has(site.site_id))
  coverageCenterSource.addFeatures(buildCoverageCenterFeatures(contributingSites, contributingSet))
}

function updateCells() {
  cellsSource.clear()
  const siteOrder = props.sites.map(s => s.site_id)
  cellsSource.addFeatures(buildMosaicCellFeatures(props.cells, siteOrder, props.selectedCell))
}

// ── Capas de overlay compartidas con el viewer de un solo radar (D49) ────
// Mismos zIndex que RadarMap.vue: satélite bajo el raster (3 < 5), viento
// 15, rayos 19 (sobre labels 18, bajo celdas 20). Mismo contrato que allá
// durante la reproducción (D33/D31): el viento sigue vivo sobre el grid
// congelado, los rayos se ocultan.
function updateSatellite() {
  if (!satelliteLayer) return
  satelliteLayer.setVisible(props.satEnabled)
  if (props.satEnabled) {
    const meta = activeMeta()
    setSatelliteTime(satelliteLayer, meta ? `${meta.slot_time}Z` : null)
  }
}

function updateWind() {
  if (!windLayer) return
  windLayer.setPaused(false)
  windLayer.setGrid(props.windGrid)
}

function updateLightning() {
  if (!lightningLayer) return
  lightningLayer.setPaused(props.animPlaying)
  lightningLayer.setStrikes(props.lightningStrikes)
}

function updateBaseMap() {
  if (!baseLayer || !labelsLayer) return
  const { base, labels } = createBaseMapSources(props.baseMap)
  baseLayer.setSource(base)
  baseLayer.setVisible(base !== null)
  labelsLayer.setSource(labels)
  labelsLayer.setVisible(labels !== null)
}

function updateRasterLayer() {
  rasterRequestId += 1
  const requestId = rasterRequestId
  if (rasterLayer) {
    map?.removeLayer(rasterLayer)
    rasterLayer.dispose()
    rasterLayer = undefined
  }
  emit('cursor', null)
  rasterLoaded.value = 'none'

  const { raster, productDef } = props
  if (!map || !raster?.cog_url || !productDef) return
  rasterLoaded.value = 'false'

  // geometría POR FILA (D43): se registra la proyección de ESTE raster, no
  // una compartida por el dominio — ver nota de registerDomainProjection.
  const projCode = registerDomainProjection(raster.proj4)

  getCogBlob(raster.r2_key, raster.cog_url)
    .then((blob) => {
      if (requestId !== rasterRequestId || !map) return

      const source = new GeoTIFF({
        sources: [{ blob }],
        normalize: false,
        interpolate: false,
        projection: projCode,
        transition: 0,
      })
      source.on('change', () => {
        if (source.getState() === 'error') {
          emit('rasterError', t('mosaic.cogLoadError', { key: raster.r2_key }))
        }
      })
      const style = rasterStyle(productDef.palette, raster.value_scale, raster.value_offset, raster.max_level)

      if (requestId !== rasterRequestId || !map) return

      rasterLayer = new WebGLTileLayer({ source, style, opacity: props.opacity, zIndex: 5 })
      map.addLayer(rasterLayer)
      map.once('rendercomplete', () => { rasterLoaded.value = 'true' })
    })
    .catch(() => {
      if (requestId !== rasterRequestId) return
      emit('rasterError', t('mosaic.cogLoadError', { key: raster.r2_key }))
    })
}

// ── Modo animación (P4.1) ────────────────────────────────────────────────

function teardownPool() {
  pool?.dispose()
  pool = undefined
}

function initOrUpdatePool() {
  if (!map || !props.productDef || !animationMode()) return
  // altas/bajas de capa hacen que OL emita un moveend propio: que no herede
  // un gesto viejo y se lo lleve puesto el playback recién arrancado
  resetMoveOrigin()
  const frames = props.frames!
  // calibración canónica del producto, fija entre slots (shared/contract):
  // un solo estilo vale para toda la ventana
  const style = rasterStyle(
    props.productDef.palette,
    frames[0]!.value_scale,
    frames[0]!.value_offset,
    frames[0]!.max_level,
  )
  if (!pool) {
    // proyección POR FRAME: la malla del dominio se recalcula al añadir un
    // radar, así que dos frames de la misma ventana pueden traer proj4 distinto
    pool = new FramePool<MosaicRasterMeta>(map, f => registerDomainProjection(f.proj4), style, {
      onFrameReady: (i) => {
        emit('frameReady', i)
        if (i === props.activeFrame) rasterLoaded.value = 'true'
      },
      onFrameError: (i, message) => {
        emit('frameError', i, message)
        emit('rasterError', message)
      },
    }, props.opacity)
  }
  else {
    pool.setStyle(style)
  }
  rasterLoaded.value = 'false'
  pool.setFrames(frames)
  pool.activate(props.activeFrame)
}

// scrubbing / avance: swap dentro del mismo pool, sin refetch si ya estaba listo
function showFrame(i: number) {
  if (!animationMode() || !pool) return
  pool.activate(i)
  rasterLoaded.value = pool.isReady(i) ? 'true' : 'false'
  updateCoverage()
  updateSatellite()
}

onMounted(() => {
  const { base, labels } = createBaseMapSources(props.baseMap)
  baseLayer = new TileLayer({ source: base ?? undefined, zIndex: 0, visible: base !== null })
  satelliteLayer = createSatelliteLayer(props.satVariant, props.satOpacity)
  satelliteLayer.setZIndex(3)
  satelliteLayer.setVisible(props.satEnabled)
  labelsLayer = new TileLayer({ source: labels ?? undefined, zIndex: 18, visible: labels !== null })
  map = new Map({
    target: container.value,
    controls: defaultControls({ zoom: false }),
    // Interacciones explícitas en vez de las que `Map` monta solo: OL 10.9
    // las construye con `onFocusOnly: true` (ver `ol/Map.js`), y esa opción
    // SOLO muerde cuando el elemento target tiene `tabindex` — que es lo que
    // pide la accesibilidad por teclado (D54). El efecto era que `DragPan` y
    // `MouseWheelZoom` exigían que el mapa YA tuviera el foco: el foco llega
    // en `mousedown`, posterior al `pointerdown` donde OL evalúa la condición,
    // así que el PRIMER arrastre tras cargar la página no movía nada. Con
    // `onFocusOnly: false` el comportamiento vuelve a ser el de antes de poner
    // `tabindex` (sin el atributo, `focusWithTabindex` se cortocircuitaba a
    // `true`), y el teclado sigue funcionando: KeyboardPan/KeyboardZoom no
    // usan esta opción, solo necesitan que el keydown llegue al target.
    interactions: defaultInteractions({ onFocusOnly: false }),
    layers: [
      baseLayer,
      satelliteLayer,
      (coverageMaskLayer = new CoverageMaskLayer({ zIndex: 10, visible: props.showCoverage })),
      (windLayer = new WindParticleLayer({ zIndex: 15, seed: 1 })),
      (coverageCenterLayer = new VectorLayer({
        source: coverageCenterSource,
        zIndex: 11,
        visible: props.showCoverage,
        style: f => coverageCenterStyle(f as never, theme.value),
      })),
      labelsLayer,
      (lightningLayer = new LightningLayer({ zIndex: 19 })),
      (cellsLayer = new VectorLayer({
        source: cellsSource,
        zIndex: 20,
        // mismo criterio que la capa de fenómenos del viewer de un solo
        // radar (RadarMap.vue): con decenas de celdas de varios sitios, el
        // declutter sacrifica labels solapados antes que markers
        declutter: true,
        style: f => mosaicCellStyle(f as never, theme.value),
      })),
    ],
    view: new View({ center: fromLonLat(domainCenter()), zoom: 6 }),
  })

  applyTheme()

  map.on('pointermove', (evt) => {
    if (evt.dragging) {
      emit('cursor', null)
      return
    }
    const [lon, lat] = toLonLat(evt.coordinate)
    const activeLayer = animationMode() ? pool?.getActiveLayer() : rasterLayer
    const meta = activeMeta()
    if (!activeLayer || !meta) {
      emit('cursor', { lon, lat, level: null, value: null, rangeFolded: false })
      return
    }
    const data = activeLayer.getData(evt.pixel)
    const level = data && !(data instanceof DataView) && data.length > 0 ? Number(data[0]) : Number.NaN
    const sample = sampleFromLevel(level, meta.value_scale, meta.value_offset, false)
    emit('cursor', { lon, lat, level: sample?.level ?? null, value: sample?.value ?? null, rangeFolded: sample?.rangeFolded ?? false })
  })
  const viewport = map.getViewport()
  viewport.addEventListener('pointerleave', () => emit('cursor', null))
  // marca de gesto del usuario: ver el comentario de resetMoveOrigin()
  viewport.addEventListener('pointerdown', markUserGesture)
  viewport.addEventListener('wheel', markUserGesture, { passive: true })
  viewport.addEventListener('keydown', markUserGesture)
  map.on('movestart', () => {
    moveFromUser = userGesture
    userGesture = false
  })
  map.on('moveend', () => {
    if (animationMode()) pool?.invalidateInactive()
    if (!moveFromUser) return
    moveFromUser = false
    emit('moveEnd')
  })

  map.on('singleclick', (evt) => {
    const cellId = map!.forEachFeatureAtPixel(
      evt.pixel,
      f => (f.get('f4') === 'cell' ? (f.get('cellId') as string | null) ?? undefined : undefined),
      { layerFilter: l => l === cellsLayer, hitTolerance: 6 },
    )
    if (cellId) emit('selectCell', cellId)
  })

  updateCoverage()
  updateCells()
  updateSatellite()
  updateWind()
  updateLightning()
  if (animationMode()) initOrUpdatePool()
  else updateRasterLayer()

  resizeObserver = new ResizeObserver(() => map?.updateSize())
  resizeObserver.observe(container.value!)
})

watch(() => props.sites, () => {
  if (!map) return
  map.getView().animate({ center: fromLonLat(domainCenter()), duration: 300 })
  updateCoverage()
  updateCells()
})
watch(() => props.cells, updateCells)
watch(() => props.selectedCell, updateCells)

// cambio de dominio/producto/slot: reconstruye el modo que corresponda.
// OJO: en modo animación `raster` sigue cambiando en cada pausa (SELECT_TIME
// reasigna context.raster al frame visible). Sin el chequeo de identidad de
// abajo, pausar dispararía un rebuild completo del pool — mismo motivo que
// en RadarMap.vue.
watch(
  () => [props.raster?.r2_key, props.productDef?.code, props.frames] as const,
  (curr, prev) => {
    const [, prodCode, frames] = curr
    const [, prevProdCode, prevFrames] = prev ?? []
    if (animationMode()) {
      if (frames === prevFrames && prodCode === prevProdCode) return
      if (rasterLayer) {
        map?.removeLayer(rasterLayer)
        rasterLayer.dispose()
        rasterLayer = undefined
      }
      initOrUpdatePool()
      updateCoverage()
      updateSatellite()
    }
    else {
      teardownPool()
      updateRasterLayer()
    }
  },
)
watch(() => props.activeFrame, showFrame)
watch(() => props.animPlaying, updateLightning)
watch(() => props.opacity, (opacity) => {
  rasterLayer?.setOpacity(opacity)
  pool?.setOpacity(opacity)
})
watch(() => props.baseMap, updateBaseMap)
watch(theme, applyTheme)
watch(() => props.showCoverage, (show) => {
  coverageMaskLayer?.setVisible(show)
  coverageCenterLayer?.setVisible(show)
})
watch(() => props.contributing, updateCoverage)
watch(() => props.radiusM, updateCoverage)
watch(() => [props.satEnabled, props.raster?.slot_time, props.activeFrame], updateSatellite)
watch(() => props.satOpacity, o => satelliteLayer?.setOpacity(o))
watch(() => props.satVariant, (v) => {
  if (satelliteLayer) setSatelliteVariant(satelliteLayer, v)
})
watch(() => props.windGrid, updateWind)
watch(() => props.lightningStrikes, updateLightning)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  teardownPool()
  windLayer?.dispose()
  windLayer = undefined
  lightningLayer?.dispose()
  lightningLayer = undefined
  satelliteLayer?.dispose()
  satelliteLayer = undefined
  map?.setTarget(undefined)
})

// ── Captura para el export (F7, D61) ─────────────────────────────────────
// Mismo handle que RadarMap.vue, palabra por palabra en su contrato: se
// expone una CAPACIDAD, no la instancia `ol/Map` — `utils/export/` sigue
// agnóstico al renderer. Lo único propio del mosaico es que `activateFrame`
// cae en el `showFrame` de acá, que además re-tiempa la máscara de cobertura
// y el satélite: la cobertura viaja dentro de la fila del frame (D60), así
// que el PNG/GIF exportado dice la verdad sobre qué radares compusieron cada
// slot.
const captureHandle: MapCaptureHandle = {
  viewportEl: () => container.value ?? null,
  size: () => {
    const size = map?.getSize()
    return size && size.length === 2 ? [size[0]!, size[1]!] as const : null
  },
  settle: (timeoutMs = 2000) => new Promise<boolean>((resolve) => {
    if (!map) {
      resolve(false)
      return
    }
    map.renderSync()
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve(false)
    }, timeoutMs)
    map.once('rendercomplete', () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(true)
    })
    // `rendercomplete` NO se vuelve a disparar si el mapa ya estaba en reposo
    // cuando se enganchó el `once` — forzar un frame más garantiza el evento
    map.render()
  }),

  frameCount: () => (animationMode() ? (pool?.size() ?? 0) : 0),
  activeFrame: () => pool?.activeFrame() ?? -1,
  activateFrame: showFrame,
  frameSettled: (i: number) => pool?.isSettled(i) ?? false,
  setExportClock: (clock) => {
    windLayer?.setExportMode(clock ? clock.windDtS : null)
    lightningLayer?.setExportPhase(clock ? clock.lightningPhase : null)
    if (clock) windLayer?.stepExport()
  },
  setExportPixelRatio: (r) => {
    windLayer?.setExportPixelRatio(r)
    lightningLayer?.setExportPixelRatio(r)
  },
}


// ── Vista: zoom y «mi ubicación» (D62) ───────────────────────────────────
const viewHandle: MapViewHandle = {
  zoomBy: (delta) => {
    const view = map?.getView()
    const zoom = view?.getZoom()
    if (!view || zoom === undefined) return
    view.animate({ zoom: zoom + delta, duration: 200 })
  },
  center: () => {
    const center = map?.getView().getCenter()
    if (!center) return null
    const [lon, lat] = toLonLat(center) as [number, number]
    return { lat, lon }
  },
  centerOnUser: () => new Promise<boolean>((resolve) => {
    if (!map || typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(false)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        map?.getView().animate({
          center: fromLonLat([pos.coords.longitude, pos.coords.latitude]),
          duration: 400,
        })
        resolve(true)
      },
      // permiso denegado o sin señal: no hay nada que decir, el botón
      // simplemente no mueve el mapa
      () => resolve(false),
      { timeout: GEOLOCATION_TIMEOUT_MS },
    )
  }),
}

defineExpose({ ...captureHandle, ...viewHandle, rasterLoaded })
</script>

<template>
  <!-- Mismo contrato de teclado que RadarMap.vue — ver el comentario de allá. -->
  <div
    ref="container"
    data-testid="mosaic-map"
    class="h-full w-full"
    :data-raster-loaded="rasterLoaded"
    tabindex="0"
    role="application"
    :aria-label="t('map.ariaLabel')"
    :aria-roledescription="t('map.ariaRoleDescription')"
  />
</template>
