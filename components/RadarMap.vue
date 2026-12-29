<script setup lang="ts">
// Mapa del viewer: base OSM (Web Mercator), capa de cobertura del radar y
// capa(s) raster GeoTIFF (COG de R2) reproyectada en GPU desde la AEQD del
// radar (decisiones 2, 4, 6). Usar SIEMPRE dentro de <ClientOnly>:
// OpenLayers no corre en SSR, y el sufijo .client no sirve aquí — su
// wrapper (createClientOnly) monta con los template refs aún nulos.
//
// Modo dual (F3 paso 6): `frames` null/vacío ⇒ modo estático (una sola
// capa, flujo de F2 intacto — de esto dependen los goldens); `frames` con
// contenido ⇒ modo animación sobre un pool de capas (utils/map/frame-pool.ts).
import Feature from 'ol/Feature'
import Map from 'ol/Map'
import { defaults as defaultControls } from 'ol/control'
import { defaults as defaultInteractions } from 'ol/interaction'
import View from 'ol/View'
import { Point } from 'ol/geom'
import Polygon, { circular } from 'ol/geom/Polygon'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import WebGLTileLayer from 'ol/layer/WebGLTile'
import { fromLonLat, toLonLat } from 'ol/proj'
import GeoTIFF from 'ol/source/GeoTIFF'
import type TileSource from 'ol/source/Tile'
import VectorSource from 'ol/source/Vector'
import Fill from 'ol/style/Fill'
import Style from 'ol/style/Style'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import 'ol/ol.css'
import type { BaseMapId } from '#shared/basemaps'
import { effectiveMapTone } from '#shared/basemaps'
import { overlayTheme } from '#shared/overlay-theme'
import type { Phenomenon, Radar, RasterMeta, WindGridFile } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import Collection from 'ol/Collection'
import Draw from 'ol/interaction/Draw'
import Modify from 'ol/interaction/Modify'
import type { CursorSample } from '../utils/map/cursor'
import { sampleFromLevel } from '../utils/map/cursor'
import type { Annotation, AnnotationKind } from '../utils/export/annotations'
import {
  ANNOTATION_PROP,
  annotationFromGeometry,
  annotationStyle,
  buildAnnotationFeatures,
  drawTypeFor,
} from '../utils/map/annotation-layer'
import { createBaseMapSources } from '../utils/map/base-layers'
import { getCogBlob } from '../utils/map/cog-cache'
import { buildDownsampledCogBlob } from '../utils/map/downsample-source'
import { FramePool } from '../utils/map/frame-pool'
import { buildPhenomenaFeatures, overlayStyle } from '../utils/map/phenomena-layer'
import { registerRadarProjection } from '../utils/map/projection'
import { interpolatedPaletteStyle, rasterStyle } from '../utils/map/raster-style'
import { LightningLayer } from '../utils/map/lightning-layer'
import { createSatelliteLayer, setSatelliteTime, setSatelliteVariant, type SatVariant } from '../utils/map/satellite-layer'
import { WindParticleLayer } from '../utils/map/wind-layer'
import type { RangeUnits } from '../utils/map/reference-geometry'
import { createGeoLayer } from '../utils/map/geo-layer'
import { buildGridFeatures, buildRadialFeatures, buildRingFeatures, createReferenceLayer } from '../utils/map/reference-layer'
import type { NormalizedStrike } from '../utils/overlay/lightning-join'
import type { MapCaptureHandle } from '../utils/export/types'
import type { MapViewHandle } from '../utils/map/view-handle'
import { GEOLOCATION_TIMEOUT_MS } from '../utils/map/view-handle'

const props = withDefaults(defineProps<{
  radar: Radar
  raster: RasterMeta | null
  /** modo animación: serie completa del día cargado; null/vacío = modo estático */
  frames?: RasterMeta[] | null
  activeFrame?: number
  productDef: RasterProductDef | null
  opacity: number
  /** mapa base del catálogo (shared/basemaps.ts); 'off' apaga base y labels
   * (goldens visuales: fondo determinista) */
  baseMap?: BaseMapId
  /** overlay de alcance del radar (donut mask) — pref de usuario (D28) */
  showCoverage?: boolean
  /** overlay de fenómenos del frame mostrado, ya filtrado por capas activas (F4) */
  phenomena?: Phenomenon[] | null
  selectedCell?: string | null
  /** toggle de grupo: trayectorias pasadas de TODAS las celdas */
  showPastAll?: boolean
  /** toggle de grupo: trayectorias futuras de TODAS las celdas */
  showFutureAll?: boolean
  /** overrides individuales — visibilidad efectiva = showPastAll OR incluida aquí */
  pastCellIds?: string[]
  futureCellIds?: string[]
  /** capa de fondo GOES (NOAA WMS) — oculta mientras la animación reproduce */
  satEnabled?: boolean
  satVariant?: SatVariant
  satOpacity?: number
  /** animación reproduciendo (no solo "hay frames" — pausada cuenta como no-reproduciendo) */
  animPlaying?: boolean
  /** campo u/v GFS del frame casado (capa 'wind'); null = capa limpia */
  windGrid?: WindGridFile | null
  /** strikes normalizados de la ventana del frame (capa 'lightning');
   * null = capa limpia. Lista nueva ⇒ el bucle reinicia en fase 0 */
  lightningStrikes?: NormalizedStrike[] | null
  /** anotaciones del sitio mostrado (F7.2); null = ninguna */
  /** punto al que centrar la vista; cambiarlo anima el mapa (D62) */
  centerOn?: { lat: number, lon: number } | null
  annotations?: Annotation[] | null
  /** herramienta de dibujo activa; null = modo anotación apagado */
  annotationTool?: AnnotationKind | null
  annotationColor?: string
  /** rótulo que usará el próximo punto con la herramienta 'text' */
  annotationText?: string
  /** suavizado cliente de la capa raster estática: bilineal nativo GPU sobre el nivel
   * crudo + lerp de color (decisión 32) — modo estático únicamente */
  smooth?: boolean
  /** radio de suavizado (decisión 33): 1 = solo el lerp 1-texel de `smooth`;
   * >1 = remuestrea el nivel crudo a una grilla más gruesa antes del mismo
   * lerp — radio de curvatura mayor. Sin efecto si `smooth` es false. */
  smoothRadius?: number
  /** overlays de referencia (#21): on/off, espaciado (nm o km según `units`) */
  /** costa / fronteras / ríos Natural Earth (#22), cargados al encender la capa */
  showCoast?: boolean
  showBorders?: boolean
  showRivers?: boolean
  showRings?: boolean
  showRadials?: boolean
  showGrid?: boolean
  ringsStep?: number
  radialsStep?: number
  gridStep?: number
  units?: RangeUnits
}>(), {
  showCoast: false,
  showBorders: false,
  showRivers: false,
  showRings: false,
  showRadials: false,
  showGrid: false,
  ringsStep: 50,
  radialsStep: 30,
  gridStep: 1,
  units: 'si',
  baseMap: 'osm',
  showCoverage: true,
  smooth: false,
  smoothRadius: 1,
  frames: null,
  activeFrame: 0,
  phenomena: null,
  selectedCell: null,
  showPastAll: false,
  showFutureAll: false,
  pastCellIds: () => [],
  futureCellIds: () => [],
  satEnabled: false,
  satVariant: 'ir',
  satOpacity: 0.6,
  animPlaying: false,
  windGrid: null,
  lightningStrikes: null,
  centerOn: null,
  annotations: null,
  annotationTool: null,
  annotationColor: '#f8fafc',
  annotationText: '',
})

const emit = defineEmits<{
  cursor: [sample: CursorSample | null]
  /** toque/click fuera de una celda: abre la tarjeta del punto (D62) */
  mapPoint: [sample: CursorSample]
  rasterError: [message: string]
  frameReady: [index: number]
  frameError: [index: number, message: string]
  moveEnd: []
  selectCell: [cellId: string]
  /** trazo nuevo terminado (F7.2) — la página lo manda a annotationMachine */
  annotationAdd: [annotation: Annotation]
  /** trazo existente movido o reformado con Modify */
  annotationUpdate: [annotation: Annotation]
}>()

const { t } = useI18n()

const container = ref<HTMLDivElement>()
let resizeObserver: ResizeObserver | undefined

let map: Map | undefined
let baseLayer: TileLayer<TileSource> | undefined
let labelsLayer: TileLayer<TileSource> | undefined
let coverageLayer: VectorLayer<VectorSource> | undefined
let rasterLayer: WebGLTileLayer | undefined // modo estático
let rasterRequestId = 0 // descarta resoluciones de fetch superadas por un raster más nuevo
let pool: FramePool | undefined // modo animación
let satelliteLayer: ReturnType<typeof createSatelliteLayer> | undefined
let windLayer: WindParticleLayer | undefined
let lightningLayer: LightningLayer | undefined
const coverageSource = new VectorSource()
const phenomenaSource = new VectorSource()
let phenomenaLayer: VectorLayer<VectorSource> | undefined
let annotationLayer: VectorLayer<VectorSource> | undefined
let coastLayer: VectorLayer<VectorSource> | undefined
let bordersLayer: VectorLayer<VectorSource> | undefined
let riversLayer: VectorLayer<VectorSource> | undefined
let ringsLayer: VectorLayer<VectorSource> | undefined
let radialsLayer: VectorLayer<VectorSource> | undefined
let gridLayer: VectorLayer<VectorSource> | undefined
const ringsSource = new VectorSource()
const radialsSource = new VectorSource()
const gridSource = new VectorSource()

// tema de overlays según el tono efectivo del fondo (#20): el satélite oscurece
const theme = computed(() => overlayTheme(effectiveMapTone(props.baseMap, props.satEnabled)))

function applyTheme(): void {
  coverageLayer?.setStyle(coverageStyle())
  windLayer?.setStroke(theme.value.windStroke)
  phenomenaLayer?.changed()
  annotationLayer?.changed()
  ringsLayer?.changed()
  coastLayer?.changed()
  bordersLayer?.changed()
  riversLayer?.changed()
  radialsLayer?.changed()
  gridLayer?.changed()
}

// ── Overlays de referencia (#21) ─────────────────────────────────────────
// Anillos y radiales son del radar: geometría fija por sitio y alcance. La
// retícula es del mapa: cubre la vista entera y se rehace cuando se mueve.
function updateReference() {
  const { lon, lat } = props.radar
  const range = coverageRadiusM()
  ringsSource.clear()
  radialsSource.clear()
  if (props.showRings) ringsSource.addFeatures(buildRingFeatures(lon, lat, range, props.ringsStep, props.units))
  if (props.showRadials) radialsSource.addFeatures(buildRadialFeatures(lon, lat, range, props.radialsStep))
  updateGrid()
}

function updateGrid() {
  gridSource.clear()
  const view = map?.getView()
  const size = map?.getSize()
  const resolution = view?.getResolution()
  if (!props.showGrid || !view || !size || !resolution) return
  gridSource.addFeatures(buildGridFeatures(view.calculateExtent(size), resolution, props.gridStep))
}

function coverageStyle(): Style {
  return new Style({ fill: new Fill({ color: theme.value.maskFill }) })
}
const annotationSource = new VectorSource()
let drawInteraction: Draw | undefined
let modifyInteraction: Modify | undefined

const animationMode = () => Array.isArray(props.frames) && props.frames.length > 0

// OL emite 'moveend' tanto tras un pan/zoom real como al asentarse su propio
// render interno — no es un MapBrowserEvent, así que la librería no distingue
// los dos casos (confirmado: reconstruir el pool de animación dispara uno sin
// que medie ningún gesto). animationMachine lo interpreta siempre como pan/zoom
// real y pausa el playback, así que un moveend espurio aborta el play recién
// arrancado. El filtro es por ORIGEN, no por tiempo: un temporizador no sirve
// — en una máquina lenta (SwiftShader, 2 núcleos) un frame de render ya pasa
// de 200 ms, y cualquier ventana fija o se queda corta o se come un pan
// genuino.
//
// El gesto se consume en 'movestart', de modo que el par (gesto, movimiento)
// queda emparejado. Un click que no llega a mover el mapa (seleccionar una
// celda) sí deja la marca puesta, así que `resetMoveOrigin()` la limpia justo
// antes de cada reconstrucción del pool — el único momento en que la app
// provoca un moveend por su cuenta.
let userGesture = false
let moveFromUser = false
function markUserGesture() {
  userGesture = true
}
function resetMoveOrigin() {
  userGesture = false
  moveFromUser = false
}

// 'true' cuando el raster vigente terminó de renderizar (rendercomplete de
// OL espera a los tiles) — los goldens de Playwright esperan este attr.
// En modo animación refleja si el frame ACTIVO está listo.
const rasterLoaded = ref('none')

/** radio de cobertura en metros: mitad del ancho de la malla AEQD */
function coverageRadiusM(): number {
  const meta = animationMode() ? props.frames![props.activeFrame] : props.raster
  return meta ? (meta.width / 2) * meta.cell_m : 460_000
}

// ── Capa de fondo GOES (WMS) ─────────────────────────────────────────────
// Siempre bajo el raster (zIndex 3 < 5); se mantiene activa durante la animación.
function updateSatelliteVisibility() {
  satelliteLayer?.setVisible(props.satEnabled)
}

// dato de radar actualmente mostrado (frame activo en animación, raster en
// modo estático) — es lo que ajusta el `time` de GOES cuando la capa vuelve.
function currentDisplayTime(): string | null {
  const meta = animationMode() ? props.frames?.[props.activeFrame] : props.raster
  return meta?.vol_time ? `${meta.vol_time}Z` : null
}

function updateSatelliteTime() {
  if (satelliteLayer?.getVisible()) setSatelliteTime(satelliteLayer, currentDisplayTime())
}

// ── Capa de viento (partículas) ──────────────────────────────────────────
// Se mantiene activa durante la animación y se actualiza al cambiar el grid del frame.
function updateWind() {
  if (!windLayer) return
  windLayer.setPaused(false)
  windLayer.setGrid(props.windGrid)
}

// ── Capa de rayos (bucle animado) ────────────────────────────────────────
// Mismo contrato que viento/satélite: oculta mientras la animación
// reproduce (el micro-bucle de 5 s no compite con frames avanzando); al
// pausar vuelve con los strikes del frame en reposo, bucle desde cero.
function updateLightning() {
  if (!lightningLayer) return
  lightningLayer.setPaused(props.animPlaying)
  lightningLayer.setStrikes(props.lightningStrikes)
}

// ── Mapa base + labels (catálogo shared/basemaps.ts) ─────────────────────
// Los nombres van en capa aparte (zIndex 18: sobre raster/cobertura/viento,
// bajo fenómenos en 20) SOLO en las variantes CARTO *_nolabels; con OSM van
// horneados en el tile (labels = null) — nunca duplicados. 'off' apaga ambas.
function updateBaseMap() {
  if (!baseLayer || !labelsLayer) return
  const { base, labels } = createBaseMapSources(props.baseMap)
  baseLayer.setSource(base)
  baseLayer.setVisible(base !== null)
  labelsLayer.setSource(labels)
  labelsLayer.setVisible(labels !== null)
}

function updateCoverage() {
  coverageSource.clear()
  const center = fromLonLat([props.radar.lon, props.radar.lat])
  const circle = circular([props.radar.lon, props.radar.lat], coverageRadiusM(), 128)
  circle.transform('EPSG:4326', 'EPSG:3857')
  const circleCoords = circle.getCoordinates()
  
  // Aumentamos half a 2e7 (20 millones de metros, aprox el mundo entero) 
  // para evitar que se vean los bordes del cuadrado al hacer zoom out.
  const half = 2e7
  const worldExtent = [
    [center[0] - half, center[1] - half],
    [center[0] + half, center[1] - half],
    [center[0] + half, center[1] + half],
    [center[0] - half, center[1] + half],
    [center[0] - half, center[1] - half],
  ]
  const mask = new Polygon([worldExtent, circleCoords[0]])
  coverageSource.addFeature(new Feature(mask))
  updateReference()
}

// ── Overlay de fenómenos (F4) ────────────────────────────────────────────
// Capa vectorial independiente del modo estático/pool: en animación las
// features del volumen casado se actualizan por props sin tocar el raster.

function updatePhenomena() {
  phenomenaSource.clear()
  if (!map || !props.phenomena || props.phenomena.length === 0) return
  const projCode = registerRadarProjection(props.radar.site_id, props.radar.proj4)
  const pastSet = new Set(props.pastCellIds)
  const futureSet = new Set(props.futureCellIds)
  phenomenaSource.addFeatures(
    buildPhenomenaFeatures(props.phenomena, props.selectedCell ?? null, projCode, {
      pastVisible: cellId => props.showPastAll || (cellId !== null && pastSet.has(cellId)),
      futureVisible: cellId => props.showFutureAll || (cellId !== null && futureSet.has(cellId)),
    }),
  )
}

// centrar en celda: solo al cambiar selección (click), no en cada refresh de
// fenómenos — si no, cualquier re-poll pisa el paneo libre del usuario.
function centerOnSelectedCell() {
  if (!map || props.selectedCell === null) return
  const marker = phenomenaSource.getFeatures().find(
    f => f.get('f4') === 'cell' && f.get('cellId') === props.selectedCell,
  )
  const geom = marker?.getGeometry()
  if (geom instanceof Point) {
    map.getView().animate({ center: geom.getCoordinates(), duration: 300 })
  }
}

// ── Anotaciones (F7.2) ───────────────────────────────────────────────────
// La fuente se reconstruye desde las props: el modelo (annotationMachine)
// manda, la capa nunca guarda estado propio. Por eso el Draw NO escribe en
// `annotationSource` (dibuja sobre una Collection suelta) — si lo hiciera, el
// trazo entraría dos veces: una por OL y otra al volver por props.

function updateAnnotations() {
  annotationSource.clear()
  if (!props.annotations || props.annotations.length === 0) return
  annotationSource.addFeatures(buildAnnotationFeatures(props.annotations))
}

function teardownAnnotationTools() {
  if (drawInteraction) {
    map?.removeInteraction(drawInteraction)
    drawInteraction.dispose()
    drawInteraction = undefined
  }
  if (modifyInteraction) {
    map?.removeInteraction(modifyInteraction)
    modifyInteraction.dispose()
    modifyInteraction = undefined
  }
}

function updateAnnotationTools() {
  teardownAnnotationTools()
  const tool = props.annotationTool
  if (!map || !tool) return

  drawInteraction = new Draw({
    type: drawTypeFor(tool),
    features: new Collection(), // ver nota de arriba: la fuente la manda el modelo
    freehand: tool === 'freehand',
    maxPoints: tool === 'arrow' ? 2 : undefined,
  })
  drawInteraction.on('drawend', (event) => {
    const geometry = event.feature.getGeometry()
    if (!geometry) return
    const annotation = annotationFromGeometry(tool, geometry, {
      color: props.annotationColor,
      text: props.annotationText,
    })
    // un rótulo vacío o un trazo degenerado devuelve null: se descarta en
    // silencio, el usuario simplemente no ve aparecer nada
    if (annotation) emit('annotationAdd', annotation)
  })
  map.addInteraction(drawInteraction)

  modifyInteraction = new Modify({ source: annotationSource })
  modifyInteraction.on('modifyend', (event) => {
    event.features.forEach((feature) => {
      const previous = feature.get(ANNOTATION_PROP) as Annotation | undefined
      const geometry = feature.getGeometry()
      if (!previous || !geometry) return
      const annotation = annotationFromGeometry(previous.kind, geometry, {
        color: previous.color,
        text: previous.text,
        id: previous.id,
      })
      if (annotation) emit('annotationUpdate', annotation)
    })
  })
  map.addInteraction(modifyInteraction)
}

// ── Modo estático (F2, intacto) ─────────────────────────────────────────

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

  const { raster, productDef, radar } = props
  if (!map || !raster?.cog_url || !productDef) return
  rasterLoaded.value = 'false'

  const projCode = registerRadarProjection(radar.site_id, radar.proj4)

  // cacheado por r2_key (utils/map/cog-cache.ts): re-visitar un tiempo ya
  // mostrado (stepping, scrubbing) no vuelve a bajar el COG por red.
  getCogBlob(raster.r2_key, raster.cog_url)
    .then(async (blob) => {
      if (requestId !== rasterRequestId || !map) return // superado por un raster más nuevo

      // 'smooth': bilineal nativo de OL sobre el nivel crudo (fuente) + lerp de
      // color en vez de palette/NEAREST (estilo, ver interpolatedPaletteStyle
      // en raster-style.ts) — contornos suaves sin pipeline de canvas, mismo
      // costo de render (decisión 32). 'smoothRadius' > 1 (decisión 33):
      // el blob que entra a la MISMA fuente GeoTIFF es un COG re-muestreado a
      // grilla más gruesa (geotiff.js, un decode/encode extra por raster o
      // cambio de radio, no por frame) — radio de curvatura mayor con el
      // pipeline de reproyección de OL intacto (no un source/tileGrid a mano).
      let cogBlob = blob
      if (props.smooth && props.smoothRadius > 1) {
        try {
          cogBlob = await buildDownsampledCogBlob(blob, props.smoothRadius)
        }
        catch {
          if (requestId !== rasterRequestId) return
          emit('rasterError', `No se pudo remuestrear el COG (${raster.r2_key})`)
          return
        }
      }
      if (requestId !== rasterRequestId || !map) return // superado por un raster más nuevo

      const source = new GeoTIFF({
        sources: [{ blob: cogBlob }],
        normalize: false,
        interpolate: props.smooth,
        projection: projCode,
        // sin fade de tiles: render determinista (goldens) y frames nítidos
        transition: 0,
      })
      source.on('change', () => {
        if (source.getState() === 'error') {
          emit('rasterError', `No se pudo cargar el COG (${raster.r2_key})`)
        }
      })
      const style = props.smooth
        ? interpolatedPaletteStyle(productDef.palette, raster.value_scale, raster.value_offset, raster.max_level)
        : rasterStyle(productDef.palette, raster.value_scale, raster.value_offset, raster.max_level)

      if (requestId !== rasterRequestId || !map) return // superado por un raster más nuevo

      rasterLayer = new WebGLTileLayer({
        source,
        style,
        opacity: props.opacity,
        zIndex: 5,
      })
      map.addLayer(rasterLayer)
      map.once('rendercomplete', () => {
        rasterLoaded.value = 'true'
      })
    })
    .catch(() => {
      if (requestId !== rasterRequestId) return
      emit('rasterError', `No se pudo cargar el COG (${raster.r2_key})`)
    })
}

// ── Modo animación (F3 paso 6) ───────────────────────────────────────────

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
  const projCode = registerRadarProjection(props.radar.site_id, props.radar.proj4)
  const style = rasterStyle(
    props.productDef.palette,
    frames[0]!.value_scale,
    frames[0]!.value_offset,
    frames[0]!.max_level,
  )
  if (!pool) {
    pool = new FramePool(map, projCode, style, {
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

onMounted(() => {
  const { base, labels } = createBaseMapSources(props.baseMap)
  baseLayer = new TileLayer({ source: base ?? undefined, zIndex: 0, visible: base !== null })
  labelsLayer = new TileLayer({ source: labels ?? undefined, zIndex: 18, visible: labels !== null })
  satelliteLayer = createSatelliteLayer(props.satVariant, props.satOpacity)
  satelliteLayer.setZIndex(3)
  updateSatelliteVisibility()
  updateSatelliteTime()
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
      (coverageLayer = new VectorLayer({
        source: coverageSource,
        zIndex: 10,
        visible: props.showCoverage,
        style: coverageStyle(),
      })),
      // sobre raster (5) y máscara de cobertura (10) — el viento cubre ±6°,
      // más allá del alcance del radar —, bajo fenómenos (20). Seed fijo:
      // trayectorias deterministas (e2e) sin costo en prod.
      (windLayer = new WindParticleLayer({ zIndex: 15, seed: 1 })),
      // costa/fronteras/ríos (#22): sobre raster y viento, bajo labels (18); GeoJSON
      // estático que solo se pide al encender la capa (no frena el primer render)
      (riversLayer = createGeoLayer('rivers', () => theme.value, props.showRivers)),
      (bordersLayer = createGeoLayer('borders', () => theme.value, props.showBorders)),
      (coastLayer = createGeoLayer('coast', () => theme.value, props.showCoast)),
      // referencia geométrica (#21): sobre viento, bajo labels (18) y fenómenos (20)
      (gridLayer = createReferenceLayer(gridSource, () => theme.value, true, true)),
      (radialsLayer = createReferenceLayer(radialsSource, () => theme.value, true)),
      (ringsLayer = createReferenceLayer(ringsSource, () => theme.value, true)),
      // nombres del mapa base por encima de todo excepto fenómenos (20)
      labelsLayer,
      // destellos sobre los labels (19) — transitorios, no tapan nombres;
      // las celdas de tormenta (20) siempre ganan
      (lightningLayer = new LightningLayer({ zIndex: 19 })),
      (phenomenaLayer = new VectorLayer({
        source: phenomenaSource,
        zIndex: 20,
        // labels de cell_id con 100+ celdas: declutter sacrifica labels
        // solapados antes que markers
        declutter: true,
        style: f => overlayStyle(f, theme.value),
      })),
      // anotaciones del usuario por encima de todo (F7.2): son su lectura de
      // la escena, nada del dato las puede tapar
      (annotationLayer = new VectorLayer({
        source: annotationSource,
        zIndex: 21,
        style: f => annotationStyle(f, theme.value),
      })),
    ],
    view: new View({
      center: fromLonLat([props.radar.lon, props.radar.lat]),
      zoom: 8,
    }),
  })

  applyTheme()

  map.getView().on('change', updateGrid)
  map.on('change:size', updateGrid)
  updateGrid()

  /**
   * Muestra bajo un píxel del mapa. La usan el `pointermove` (valor bajo el
   * cursor) y el `singleclick` (tarjeta de «tocar el mapa», D62): en táctil no
   * hay cursor, así que el toque tiene que dar el mismo dato.
   */
  function sampleAtPixel(evt: { pixel: number[], coordinate: number[] }): CursorSample {
    const [lon, lat] = toLonLat(evt.coordinate)
    const activeLayer = animationMode() ? pool?.getActiveLayer() : rasterLayer
    const activeMeta = animationMode() ? props.frames?.[props.activeFrame] : props.raster
    if (!activeLayer || !activeMeta) {
      return { lon, lat, level: null, value: null, rangeFolded: false }
    }
    // getData() lee la superficie YA renderizada, no el pixel crudo del COG:
    // con 'smooth' (D32/D33) el nivel viene interpolado por GPU (radio 1) o
    // ya remuestreado antes de tocar la GPU (radio > 1) — el readout puede
    // diferir del dato fuente en ese punto exacto, sobre todo en bordes de
    // celda. sampleFromLevel() redondea antes de clasificar (ver su comentario).
    const data = activeLayer.getData(evt.pixel)
    const level = data && !(data instanceof DataView) && data.length > 0
      ? Number(data[0])
      : Number.NaN
    // Halo de suavizado en dBZ (D33): solo con smooth activo Y unidad dBZ —
    // el degradé nodata↔real de la interpolación puede leerse en cualquier
    // producto, pero solo en dBZ (value_offset muy negativo) da un "valor
    // físico" que parece plausible y confunde. Ground truth (smooth off)
    // nunca se filtra.
    const sample = sampleFromLevel(
      level,
      activeMeta.value_scale,
      activeMeta.value_offset,
      props.smooth && props.productDef?.unit === 'dBZ',
    )
    return { lon, lat, level: sample?.level ?? null, value: sample?.value ?? null, rangeFolded: sample?.rangeFolded ?? false }
  }

  map.on('pointermove', (evt) => {
    if (evt.dragging) {
      emit('cursor', null)
      return
    }
    emit('cursor', sampleAtPixel(evt))
  })
  const viewport = map.getViewport()
  viewport.addEventListener('pointerleave', () => emit('cursor', null))
  // pointerdown cubre arrastre y los botones de zoom de OL (viven dentro del
  // viewport); wheel y keydown cubren el resto de gestos de la vista. El
  // pointerup NO sirve para descartar el click que no arrastró: los botones de
  // zoom de OL disparan su animación después del click, así que el movestart
  // llega más tarde que el pointerup.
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
  // click en el marker de una celda → seleccionar (las líneas de track y
  // los anillos meso no son objetivo de click)
  map.on('singleclick', (evt) => {
    const cellId = map!.forEachFeatureAtPixel(
      evt.pixel,
      f => (f.get('f4') === 'cell' ? (f.get('cellId') as string | null) ?? undefined : undefined),
      { layerFilter: l => l === phenomenaLayer, hitTolerance: 6 },
    )
    if (cellId) {
      emit('selectCell', cellId)
      return
    }
    // Fuera de una celda: la tarjeta del punto (D62). Con el modo anotar
    // encendido el click es del `Draw`, así que no se abre nada.
    if (props.annotationTool) return
    emit('mapPoint', sampleAtPixel(evt))
  })

  updateCoverage()
  updatePhenomena()
  updateAnnotations()
  updateAnnotationTools()
  updateWind()
  updateLightning()
  if (animationMode()) initOrUpdatePool()
  else updateRasterLayer()

  // OL solo escucha 'resize' de window: un cambio de layout por flexbox
  // (abrir/cerrar tab del rail derecho, D26) angosta `container` sin disparar
  // ese evento — el canvas se queda con el tamaño viejo y se pinta por
  // encima del borde real. ResizeObserver cubre ese caso.
  resizeObserver = new ResizeObserver(() => map?.updateSize())
  resizeObserver.observe(container.value!)
})

// «Animar esta zona» (D62): centrar sin tocar el zoom — el usuario eligió
// ese encuadre, lo que pidió es mirar otro punto.
watch(() => props.centerOn, (point) => {
  if (!point || !map) return
  map.getView().animate({ center: fromLonLat([point.lon, point.lat]), duration: 300 })
})

watch(() => props.radar.site_id, () => {
  map?.getView().animate({ center: fromLonLat([props.radar.lon, props.radar.lat]), duration: 300 })
  updateCoverage()
})

// cambio de site/product/día: reconstruye el modo que corresponda.
// OJO: en modo animación `raster` no se usa para renderizar (el pool vive de
// `frames`+`activeFrame`) — sí cambia en cada pausa (SELECT_TIME reasigna
// context.raster al frame que quedó visible). Sin el chequeo de abajo, esa
// reasignación disparaba un rebuild completo del pool (dispose+refetch de
// TODOS los frames) solo por pausar, con el raster desapareciendo un rato.
watch(
  () => [props.raster?.r2_key, props.productDef?.code, props.frames, props.smooth, props.smoothRadius],
  (curr, prev) => {
    const [, prodCode, frames] = curr
    const [, prevProdCode, prevFrames] = prev ?? []
    updateCoverage()
    if (animationMode()) {
      if (frames === prevFrames && prodCode === prevProdCode) return
      if (rasterLayer) {
        map?.removeLayer(rasterLayer)
        rasterLayer.dispose()
        rasterLayer = undefined
      }
      initOrUpdatePool()
    }
    else {
      teardownPool()
      updateRasterLayer()
    }
  },
)

// scrubbing / avance de la animación: swap dentro del mismo pool, sin
// refetch si ya estaba listo (texturas ya en GPU)
function showFrame(i: number) {
  if (!animationMode() || !pool) return
  pool.activate(i)
  rasterLoaded.value = pool.isReady(i) ? 'true' : 'false'
}

watch(() => props.activeFrame, showFrame)

watch(
  () => [
    props.phenomena,
    props.selectedCell,
    props.showPastAll,
    props.showFutureAll,
    props.pastCellIds,
    props.futureCellIds,
  ],
  updatePhenomena,
)

watch(() => props.selectedCell, (cellId, prev) => {
  if (cellId !== null && cellId !== prev) centerOnSelectedCell()
})

watch(() => props.annotations, updateAnnotations)
// la herramienta se recrea entera al cambiar: un Draw no cambia de tipo de
// geometría en caliente
watch(() => props.annotationTool, updateAnnotationTools)

watch(() => props.opacity, (o) => {
  rasterLayer?.setOpacity(o)
  pool?.setOpacity(o)
})
watch(() => props.baseMap, updateBaseMap)
watch(theme, applyTheme)
watch(() => props.showCoast, v => coastLayer?.setVisible(v))
watch(() => props.showBorders, v => bordersLayer?.setVisible(v))
watch(() => props.showRivers, v => riversLayer?.setVisible(v))
watch(
  () => [props.showRings, props.showRadials, props.showGrid, props.ringsStep, props.radialsStep, props.gridStep, props.units],
  updateReference,
)
watch(() => props.showCoverage, v => coverageLayer?.setVisible(v))

watch(
  () => [props.satEnabled, props.animPlaying, props.raster, props.frames, props.activeFrame],
  () => {
    updateSatelliteVisibility()
    updateSatelliteTime()
  },
)
watch(() => [props.windGrid, props.animPlaying], updateWind)
watch(() => [props.lightningStrikes, props.animPlaying], updateLightning)
watch(() => props.satOpacity, o => satelliteLayer?.setOpacity(o))
watch(() => props.satVariant, (v) => {
  if (satelliteLayer) setSatelliteVariant(satelliteLayer, v)
})

// ── Captura para el export (F7) ──────────────────────────────────────────
// Se expone una CAPACIDAD, no la instancia `ol/Map`: `utils/export/` tiene que
// seguir agnóstico al renderer para poder testearse sin navegador. Ver
// `utils/export/types.ts`.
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
    // pinta ya lo que haya cargado: deja los canvas del DOM al día con el
    // último frameState aunque nunca llegue el rendercomplete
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

  // ── F7.3: el driver del export conduce frames y reloj ──────────────────
  // Va directo al pool y a las capas animadas, SIN pasar por el estado de la
  // página: `updateLightning()` oculta los rayos con `animPlaying`, y el
  // export quiere verlos. El driver restaura el frame original al acabar.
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

defineExpose({ ...captureHandle, ...viewHandle })

onBeforeUnmount(() => {
  teardownAnnotationTools()
  resizeObserver?.disconnect()
  resizeObserver = undefined
  rasterRequestId += 1 // invalida cualquier fetch de raster en curso
  teardownPool()
  windLayer?.dispose()
  windLayer = undefined
  lightningLayer?.dispose()
  lightningLayer = undefined
  satelliteLayer?.dispose()
  satelliteLayer = undefined
  map?.setTarget(undefined)
  map = undefined
})
</script>

<template>
  <!--
    `tabindex="0"` no es decorativo: sin él el viewport nunca recibe foco y las
    interacciones KeyboardPan/KeyboardZoom que `defaults()` de OL ya monta no
    disparan jamás. `role="application"` es lo único que hace que un lector de
    pantalla entregue las flechas al mapa en vez de moverlas por el buffer
    virtual; es aceptable acá porque dentro del div solo hay canvas — todo dato
    legible (celdas, valor bajo el cursor, VWP) vive en paneles fuera del mapa.
    El listener global de flechas de la página se desactiva mientras el foco
    está acá dentro, si no un ArrowLeft paneaba Y saltaba de frame a la vez.
  -->
  <div
    ref="container"
    data-testid="radar-map"
    :data-raster-loaded="rasterLoaded"
    class="h-full w-full"
    tabindex="0"
    role="application"
    :aria-label="t('map.ariaLabel')"
    :aria-roledescription="t('map.ariaRoleDescription')"
  />
</template>
