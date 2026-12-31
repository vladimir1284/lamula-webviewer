<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useActor } from '@xstate/vue'
import { fromPromise } from 'xstate'
import type { BaseMapId } from '#shared/basemaps'
import type {
  LightningBucketFile,
  LightningBucketMeta,
  Phenomenon,
  RasterMeta,
  VwpLevel,
  WindGridFile,
  WindGridMeta,
  WindLevel,
} from '#shared/contract'
import { zLightningBucketFile, zWindGridFile } from '#shared/contract'
import { isReflectivity, rasterProductDef } from '#shared/products'
import { loadAnnotations, saveAnnotations } from '../../../composables/useAnnotations'
import { useSeoPage, useSeoProduct } from '../../../composables/useSeoPage'
import { loadPrefs, PREF_DEFAULTS, savePrefs } from '../../../composables/useViewerPrefs'
import { rememberSite } from '../../../composables/useRecentSites'
import { NEARBY_NOTICE_MS, takeNearbyFlag } from '../../../composables/useNearbyNotice'
import { useTimebar } from '../../../composables/useTimebarVisibility'
import { useTimelineWindow } from '../../../composables/useTimelineWindow'
import { useThemeBase } from '../../../composables/useThemeBase'
import type { ReferenceSpacing } from '../../../composables/useReferenceSpacing'
import { loadSpacing, saveSpacing } from '../../../composables/useReferenceSpacing'
import { REFERENCE_DEFAULTS } from '../../../utils/map/reference-geometry'
import { annotationMachine, annotationsOf } from '../../../machines/annotation'
import { animationMachine } from '../../../machines/animation'
import { useFeedbackActor } from '../../../composables/useFeedbackActor'
import { overlayMachine } from '../../../machines/overlay'
import type { OverlayLayerId, PanelId } from '../../../machines/overlay'
import { viewerMachine } from '../../../machines/viewer'
import type { DisplayQueryParams, NavigateParams, OverlayQueryParams, PrefsParams } from '../../../machines/viewer'

import type { Annotation, AnnotationKind } from '../../../utils/export/annotations'
import type { CursorSample } from '../../../utils/map/cursor'
import type { MapCaptureHandle } from '../../../utils/export/types'
import type { MapViewHandle } from '../../../utils/map/view-handle'
import { formatFull, formatFullParts } from '../../../utils/time-display'
import { dayWindow72h, dayWindowAround } from '../../../utils/time-window'
import type { ArchiveRange } from '../../../utils/timeline/archive'
import { loadRange } from '../../../utils/timeline/archive'
import { computeGaps } from '../../../utils/timeline/gaps'
import { convertRasterValue } from '../../../utils/units'

const DEFAULT_OPACITY = 0.8
const DEFAULT_BASE = 'osm' as const
const DEFAULT_SAT = false
const DEFAULT_SAT_VARIANT = 'ir' as const
const DEFAULT_SAT_OPACITY = 0.6
const QUERY_SYNC_DEBOUNCE_MS = 300
// tras pausar la animación, espera esto antes de resincronizar overlays
// (fenómenos/VWP) al frame visible — evita fetch por cada frame reproducido
const OVERLAY_RESUME_DELAY_MS = 3000

definePageMeta({
  key: route => route.params.site as string,
  // params malformados → 404 de Nuxt (corre también en SSR). La validez
  // semántica de la fecha (mes 13, hora 25) se resuelve abajo con pathToIso.
  validate(route) {
    const { site, product, time } = route.params
    if (typeof site !== 'string' || !/^[A-Z0-9]{3}$/.test(site)) return false
    if (typeof product !== 'string' || !/^\d+$/.test(product)) return false
    if (typeof time === 'string' && time !== '' && !/^\d{8}T\d{6}$/.test(time)) return false
    return true
  },
})

const route = useRoute()
const { t } = useI18n()
const demoJob = !!useRuntimeConfig().public.demoJob
const casosOnly = !!useRuntimeConfig().public.casosOnly
const prefsDialog = ref<{ open: () => void }>()
const alertsDialog = ref<{ open: () => void }>()
const timelineMenu = ref<{ open: () => void }>()
const exportDialog = ref<{ open: () => void }>()
// handle de captura que expone RadarMap (F7) — no es la instancia de ol/Map
// El mapa expone dos contratos: el de captura (export, D40) y el de vista
// (zoom y ubicación, D62). La página sostiene los dos con la misma ref.
const radarMap = ref<(MapCaptureHandle & MapViewHandle) | null>(null)

const { data: radars, error: radarsError } = await useFetch('/api/radars')
const { data: products } = await useFetch('/api/products')
// solo para el link "ver mosaico" del chip de marca (D43/P4) — no afecta
// nada del flujo de un solo radar si falla o si el sitio no pertenece a
// ningún dominio
const { data: mosaicDomains } = await useFetch('/api/mosaic/domains')

const initialRoute = parseViewerRoute(route)
if (!initialRoute) {
  throw createError({ statusCode: 404, statusMessage: 'Ruta de viewer inválida' })
}

// Instante "ahora" para la vista live, calculated una vez en SSR (viaja en el
// payload; recalcular en cliente rompería la key del useFetch de abajo).
const nowT = useState('viewer-now', () => new Date().toISOString().slice(0, 19)).value
const tInitial = initialRoute.time ?? nowT

// Closest inicial en SSR: shell + metadata servidos; la máquina posee todo
// el ciclo de vida posterior (este fetch no re-observa nada).
const { data: initialRaster, error: initialRasterError } = await useFetch<RasterMeta>(
  '/api/rasters/closest',
  {
    key: `viewer-closest:${initialRoute.site}:${initialRoute.product}:${tInitial}`,
    query: { site: initialRoute.site, product: initialRoute.product, t: tInitial },
    watch: false,
  },
)

const dayInitial = tInitial.slice(0, 10)

/** Serie de la barra de tiempo: el día UTC, o el intervalo del archivo (D65). */
function fetchSeries(input: { site: string, product: number, day: string, range?: ArchiveRange | null }): Promise<RasterMeta[]> {
  const loadDay = (day: string) => $fetch<RasterMeta[]>('/api/rasters/day', {
    query: { site: input.site, product: input.product, day },
  })
  return input.range ? loadRange(input.range, loadDay, r => r.vol_time) : loadDay(input.day)
}

// Timeline inicial en SSR: misma lógica — evita el parpadeo de un loading
// client-only al primer paint.
const initialRange = initialRoute.range
const { data: initialTimes, error: initialTimesError } = await useAsyncData(
  `viewer-day:${initialRoute.site}:${initialRoute.product}:${initialRange ? `${initialRange.from}:${initialRange.to}` : dayInitial}`,
  () => fetchSeries({ site: initialRoute.site, product: initialRoute.product, day: dayInitial, range: initialRange }),
)

const navigate = useViewerNavigate()
const router = useRouter()
const localePath = useLocalePath()
// Vuelta a la página del demo: en el de jobs es la misma instancia; en el de casos, otra (NUXT_PUBLIC_DEMO_URL).
const demoUrl = (useRuntimeConfig().public.demoUrl as string).replace(/\/$/, '')
const demoHref = !demoJob ? null : casosOnly ? (demoUrl ? demoUrl + localePath('/demo') : null) : localePath('/demo')

// query modifiers (opacity/base/satélite) con replace debounced — solo si
// difieren del default, para no ensuciar la URL con el estado inicial
let queryTimer: ReturnType<typeof setTimeout> | undefined
function syncQuery(params: DisplayQueryParams) {
  clearTimeout(queryTimer)
  queryTimer = setTimeout(() => {
    const query = { ...route.query }
    if (params.opacity === DEFAULT_OPACITY) delete query.opacity
    else query.opacity = String(params.opacity)
    if (params.base === DEFAULT_BASE) delete query.base
    else query.base = params.base
    if (params.sat === DEFAULT_SAT) delete query.sat
    else query.sat = params.sat ? '1' : '0'
    if (params.satVariant === DEFAULT_SAT_VARIANT) delete query.satVar
    else query.satVar = params.satVariant
    if (params.satOpacity === DEFAULT_SAT_OPACITY) delete query.satOp
    else query.satOp = String(params.satOpacity)
    router.replace({ query })
  }, QUERY_SYNC_DEBOUNCE_MS)
}
onBeforeUnmount(() => clearTimeout(queryTimer))

// toggles de overlays (D23): replace inmediato, sin debounce — acciones
// discretas; ausencia en la query = default off (URLs de F3 intactas)
function syncOverlayQuery(params: OverlayQueryParams) {
  const patch = overlayQueryPatch(params)
  const query = Object.fromEntries(
    Object.entries({ ...route.query, ...patch }).filter(([, v]) => v !== undefined),
  )
  router.replace({ query })
}

const machine = viewerMachine.provide({
  actors: {
    fetchClosest: fromPromise(async ({ input }) => {
      try {
        return await $fetch<RasterMeta>('/api/rasters/closest', {
          query: { site: input.site, product: input.product, t: input.t },
        })
      }
      catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404) return null
        throw err
      }
    }),
    fetchDay: fromPromise(({ input }) => fetchSeries(input)),
    fetchStep: fromPromise(async ({ input }) => {
      try {
        return await $fetch<RasterMeta>(`/api/rasters/${input.mode}`, {
          query: { site: input.site, product: input.product, t: input.t },
        })
      }
      catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404) return null
        throw err
      }
    }),
  },
  actions: {
    navigate: (_, params: NavigateParams) => navigate(params.patch, params.mode),
    persistPrefs: (_, params: PrefsParams) => savePrefs(params),
    syncQuery: (_, params: DisplayQueryParams) => syncQuery(params),
    syncOverlayQuery: (_, params: OverlayQueryParams) => syncOverlayQuery(params),
  },
})

const { snapshot, send } = useActor(machine, {
  input: {
    radars: radars.value ?? [],
    products: products.value ?? [],
    route: initialRoute,
    nowT,
    initialRaster: initialRaster.value ?? null,
    initialError:
      initialRasterError.value && initialRasterError.value.statusCode !== 404
        ? initialRasterError.value.statusMessage ?? initialRasterError.value.message
        : null,
    initialTimes: initialTimes.value ?? [],
    initialTimelineError: initialTimesError.value
      ? initialTimesError.value.statusMessage ?? initialTimesError.value.message
      : null,
  },
})

// URL manda: todo cambio de ruta (selects, stepping, back/forward) entra a
// la máquina como evento; ella decide si refetchear (guard sameFrame).
watch(
  () => route.fullPath,
  () => {
    const parsed = parseViewerRoute(route)
    if (parsed) send({ type: 'ROUTE_CHANGED', route: parsed })
  },
)
onMounted(() => {
  send({ type: 'MOUNTED' })
  // prefs de display (D28): localStorage no existe en SSR — el contexto
  // arranca con placeholders (clock:'utc') y aquí entran los valores reales;
  // sin nada guardado aplican los defaults (clock:'local')
  const prefs = loadPrefs()
  send({
    type: 'PREFS_LOADED',
    prefs: {
      coverage: prefs?.coverage ?? PREF_DEFAULTS.coverage,
      units: prefs?.units ?? PREF_DEFAULTS.units,
      clock: prefs?.clock ?? PREF_DEFAULTS.clock,
      animationFrames: prefs?.animationFrames ?? PREF_DEFAULTS.animationFrames,
      smooth: prefs?.smooth ?? PREF_DEFAULTS.smooth,
      smoothRadius: prefs?.smoothRadius ?? PREF_DEFAULTS.smoothRadius,
      showPalette: prefs?.showPalette ?? PREF_DEFAULTS.showPalette,
    },
  })
  applyInitialBase()
  recentSites.value = rememberSite(ctx.value.site)


  const flagged = takeNearbyFlag()
  if (flagged && flagged === ctx.value.site) {
    nearbySite.value = flagged
    nearbyTimer = setTimeout(() => { nearbySite.value = null }, NEARBY_NOTICE_MS)
  }
})
onBeforeUnmount(() => { if (nearbyTimer) clearTimeout(nearbyTimer) })


const ctx = computed(() => snapshot.value.context)

// Mapa base por defecto (D62): `?base=` manda, debajo la elección guardada y,
// sin ninguna, el tema — también cuando cambia en caliente.
const { applyInitialBase } = useThemeBase({
  current: () => ctx.value.base,
  inUrl: () => route.query.base !== undefined,
  select: base => send({ type: 'SELECT_BASE', base, auto: true }),
})

// Historial de radares para la hoja de cambio (D62). Se recuerda al montar y
// cada vez que la URL cambia de sitio — no en cada navegación: volver al
// mismo radar no debería reordenar nada. Va DESPUÉS de `ctx`: el getter del
// watch se evalúa al declararlo, y antes de esa línea `ctx` está en su zona
// muerta temporal (el SSR devolvía un 500).
// Tarjeta de «tocar el mapa» (D62). Estado efímero y local: no es
// compartible, así que no viaja en la URL (D23) ni en la máquina.
// Aviso de cercanía (D62): lo dejó la raíz al elegir el radar por geolocalización.
const radarChip = ref<{ openPicker: () => void } | null>(null)
const nearbySite = ref<string | null>(null)
let nearbyTimer: ReturnType<typeof setTimeout> | null = null

// Panel de identidad desplegado en escritorio (D62).
const detailsOpen = ref(true)
// Móvil girado: con 390 px de alto el panel abierto tapa la barra de tiempo.
onMounted(() => {
  if (window.matchMedia('(min-width: 768px) and (max-height: 480px)').matches) detailsOpen.value = false
})

const mapPoint = ref<CursorSample | null>(null)
const mapCenter = ref<{ lat: number, lon: number } | null>(null)
const vcpInfoModal = ref<{ open: () => void }>()

function onMapPoint(sample: CursorSample) {
  // Solo en pantallas táctiles/estrechas. La tarjeta existe porque en táctil
  // no hay cursor; en escritorio el valor ya se lee al pasar el ratón, y
  // abrir una tarjeta que tapa la hoja del tiempo con cada click sería un
  // estorbo. Se consulta en el gesto, no al montar: nada que hidratar.
  if (window.matchMedia('(min-width: 768px)').matches) return
  mapPoint.value = sample
}

/** «Animar esta zona»: centra el mapa en el punto y arranca la animación. */
function onAnimateHere() {
  const point = mapPoint.value
  mapPoint.value = null
  if (point) mapCenter.value = { lat: point.lat, lon: point.lon }
  if (!animPlaying.value) onToggleAnimation()
}

/** Compartir: la URL actual, que ya reproduce exactamente lo que se ve. */
async function onShare() {
  const url = window.location.href
  try {
    if (navigator.share) await navigator.share({ url })
    else await navigator.clipboard.writeText(url)
  }
  catch {
    // el usuario canceló el diálogo nativo, o no hay permiso de portapapeles
  }
}

const recentSites = ref<string[]>([])
watch(() => ctx.value.site, (site) => {
  if (site) recentSites.value = rememberSite(site)
})

// DataModal (D37): panel acoplado a la derecha, visible con v-if="ctx.panel"
// directo en el template — no necesita open()/close() imperativos (antes
// era un <dialog>, D36). El cierre (✕) dispara onDataModalClose →
// SELECT_PANEL null; cambiar de tab CON el panel abierto no pasa por acá,
// DataModal emite update:panel directo (ver onDataModalUpdatePanel).
function onDataModalClose() {
  if (ctx.value.panel !== null) send({ type: 'SELECT_PANEL', panel: null })
}
function onDataModalUpdatePanel(panel: PanelId) {
  send({ type: 'SELECT_PANEL', panel })
}
const radar = computed(() => ctx.value.radars.find(r => r.site_id === ctx.value.site) ?? null)
const mosaicDomainForSite = computed(() =>
  (mosaicDomains.value ?? []).find(d => d.site_ids.includes(ctx.value.site)) ?? null,
)
const mosaicPath = computed(() =>
  mosaicDomainForSite.value ? localePath(`/mosaic/${mosaicDomainForSite.value.domain_id}/${ctx.value.product}`) : null,
)
const rasterProducts = computed(() => ctx.value.products.filter(p => p.kind === 'raster'))
const productDef = computed(() => rasterProductDef(ctx.value.product))

// SEO: título/descr./canonical por radar+producto. El canonical omite el
// instante del path (ver useSeoPage) y el texto va a <SeoIntro>.
const seoProduct = useSeoProduct()
const seo = computed(() => {
  const product = seoProduct(ctx.value.product, ctx.value.products)
  const vars = { site: ctx.value.site, product: product.name }
  const description = t('seo.viewerDescription', vars)
  return {
    title: t('seo.viewerTitle', vars),
    description,
    path: `/${ctx.value.site}/${ctx.value.product}`,
    heading: t('seo.viewerHeading', vars),
    paragraphs: [description, product.about, t('seo.about')].filter(Boolean),
  }
})
useSeoPage(seo)

const raster = computed(() => (snapshot.value.matches({ raster: 'shown' }) ? ctx.value.raster : null))
const rasterEmpty = computed(() => snapshot.value.matches({ raster: 'empty' }))
const rasterFetchError = computed(() =>
  snapshot.value.matches({ raster: 'error' }) ? ctx.value.rasterError : null,
)

// ── Intervalo del archivo (D65) ──────────────────────────────────────────
const archiveDialog = ref<{ open: () => void }>()
/** Instantes disponibles. La ventana se ancla a `last_seen_at` (decisión 11),
 * no al reloj —un radar caído sigue mostrando lo que tiene—, y se lee de nuevo
 * en cada apertura: la página puede llevar horas abierta. En el visor de casos
 * se ancla al instante que se ve: un radar puede tener casos de años distintos. */
async function loadArchive(): Promise<string[]> {
  const { site, product, time } = ctx.value
  const fresh = (await $fetch('/api/radars')).find(r => r.site_id === site)
  if (!fresh) return []
  const span = casosOnly && time ? dayWindowAround(time) : dayWindow72h(fresh.last_seen_at)
  const days = await Promise.all(span.map(day =>
    $fetch<string[]>('/api/rasters/times', { query: { site, product, day } })))
  return days.flat()
}
const timelineEmpty = computed(() => snapshot.value.matches({ timeline: 'empty' }))
const timelineFetchError = computed(() =>
  snapshot.value.matches({ timeline: 'error' }) ? ctx.value.timelineError : null,
)

// 'refreshingTick' (poll de en-vivo cada 30s) cuenta como ready: los `times`
// previos siguen siendo válidos mientras se refetchea en silencio — si no,
// la strip se desmonta/remonta en cada tick y parpadea (v-else-if cae al
// medio sin match ni un instante).
const timelineReady = computed(() =>
  snapshot.value.matches({ timeline: 'ready' }) || snapshot.value.matches({ timeline: 'refreshingTick' }),
)

// Se pliega sola a los 5 s salvo que el usuario la abra o la use; la elección
// se comparte entre el viewer de un radar y el de mosaico.
const { collapsed: timebarCollapsed, toggle: onToggleTimebar, hold: holdTimebar, hover: hoverTimebar } = useTimebar(timelineReady)
// lista completa del día, solo para gating de step en el extremo (no se renderiza)
const dayTimes = computed(() => ctx.value.times.map(r => r.vol_time))
// Lo que dibuja la barra: nunca el día ni el intervalo enteros
const { view: timelineWindowMeta, thinned: rangeThinned, neighbor: rangeNeighbor, moveTo: moveWindow } = useTimelineWindow<RasterMeta>({
  rows: () => ctx.value.times,
  time: () => ctx.value.time,
  range: () => ctx.value.range,
  detail: () => ctx.value.detail,
  frames: () => ctx.value.animationFrames,
  timeOf: r => r.vol_time,
})
const timelineTimes = computed(() => timelineWindowMeta.value.map(r => r.vol_time))
const timelineGaps = computed(() => computeGaps(timelineTimes.value))
// resaltar el frame realmente mostrado; si aún no resolvió, el time pedido
const timelineCurrent = computed(() => raster.value?.vol_time ?? ctx.value.time)
const currentIdx = computed(() =>
  ctx.value.time !== null ? dayTimes.value.indexOf(ctx.value.time) : -1,
)
// dentro de los vecinos locales siempre se puede pisar; en el extremo,
// depende de si ya se confirmó (404) que no hay más en esa dirección
const canStepPrev = computed(() =>
  ctx.value.range ? rangeNeighbor(-1) !== null : currentIdx.value > 0 || !ctx.value.atStart)
const canStepNext = computed(() =>
  ctx.value.range
    ? rangeNeighbor(1) !== null
    : (currentIdx.value !== -1 && currentIdx.value < dayTimes.value.length - 1) || !ctx.value.atEnd)

function onTimelineSelect(time: string) {
  send({ type: 'SELECT_TIME', time })
}
function onTimelineStep(dir: 1 | -1) {
  // con intervalo no se sale de él: los extremos son los que se eligieron
  if (ctx.value.range) {
    const time = rangeNeighbor(dir)
    if (time) send({ type: 'SELECT_TIME', time })
    return
  }
  send({ type: 'STEP', dir })
}

// ── Animación (F3 paso 6) ────────────────────────────────────────────────
// Modo estático (F2, RadarMap con :raster) hasta que el usuario presiona
// play por primera vez; a partir de ahí RadarMap pasa a modo pool
// (:frames) y lo mantiene aun en pausa (scrubbing reutiliza el mismo pool).
const ANIM_BASE_FPS = 2
const { snapshot: animSnapshot, send: animSend } = useActor(animationMachine, {
  input: { fps: ANIM_BASE_FPS, lastFrameDwellMs: 1500 },
})
const animationEngaged = ref(false)

// selector .5x/1x/2x/3x: 1x preserva el ritmo ya afinado del proyecto
// (ANIM_BASE_FPS), el resto escala sobre esa base
const animSpeed = ref(1)
function onSpeedChange(speed: number) {
  animSpeed.value = speed
  animSend({ type: 'SPEED', fps: ANIM_BASE_FPS * speed })
}
const pendingAutoPlay = ref(false)

const _rawAnimFrames = computed(() => {
  if (!animationEngaged.value) return null
  return timelineWindowMeta.value.length > 0 ? timelineWindowMeta.value : null
})

const animFrames = ref<RasterMeta[] | null>(null)
watch(_rawAnimFrames, (newFrames) => {
  if (!newFrames) {
    animFrames.value = null
    return
  }
  const oldFrames = animFrames.value
  let shouldUpdate = false
  
  if (!oldFrames) {
    shouldUpdate = true
  } else if (oldFrames.length !== newFrames.length) {
    shouldUpdate = true
  } else if (newFrames.some((f, i) => f.r2_key !== oldFrames[i].r2_key)) {
    shouldUpdate = true
  }
  
  if (shouldUpdate) {
    animFrames.value = newFrames
  }
}, { immediate: true })

const animPlaying = computed(() => animSnapshot.value.matches('playing'))

const activeFrameIndex = computed(() => {
  const frames = animFrames.value
  if (!frames || frames.length === 0) return 0
  
  if (animPlaying.value) {
    return animSnapshot.value.context.index
  }
  
  const idx = frames.findIndex(r => r.vol_time === ctx.value.time)
  return Math.max(0, idx)
})

function engageAnimation() {
  animationEngaged.value = true
  // arrancar una animación apaga el checkbox "en vivo" — el loop de refresco
  // no debe pisar el frame que la animación está reproduciendo
  send({ type: 'SET_LIVE_REFRESH', value: false })
  if (animSnapshot.value.matches('paused')) {
    animSend({ type: 'PLAY' })
  } else {
    pendingAutoPlay.value = true
  }
}

function onToggleAnimation() {
  if (!animationEngaged.value) {
    engageAnimation()
    return
  }
  const wasPlaying = animSnapshot.value.matches('playing')
  animSend({ type: 'TOGGLE' })
  if (wasPlaying) {
    // decisión F3: durante playback la URL no se toca; al pausar, replace
    // con el frame que quedó visible
    const volTime = animFrames.value?.[animSnapshot.value.context.index]?.vol_time
    if (volTime) send({ type: 'SELECT_TIME', time: volTime })
  }
}

/** Vuelve al modo estático. La animación solo arranca con el botón (D65). */
function stopAnimation() {
  pendingAutoPlay.value = false
  animationEngaged.value = false
}
// Elegir un intervalo, cambiar de vista o volver atrás en el historial cambia
// qué observaciones hay: nada de eso debe dejar algo reproduciéndose.
// Fuentes por separado: un getter que devuelve un array nuevo se dispara con
// cualquier evento de la máquina, también con el propio play.
watch([() => ctx.value.range?.from, () => ctx.value.range?.to, () => ctx.value.detail], stopAnimation)

function onApplyRange(range: ArchiveRange) {
  send({ type: 'SELECT_RANGE', range })
}
function onExitRange() {
  send({ type: 'CLEAR_RANGE', now: new Date().toISOString().slice(0, 19), live: !casosOnly })
}
function onSetDetail(detail: boolean) {
  send({ type: 'SET_DETAIL', detail, time: displayedVolTime.value })
}
/** Navegador del intervalo: desde Resumen, además, entra en Detalle. */
function onMoveWindow(target: { start: string, time: string }) {
  stopAnimation()
  moveWindow(target)
  if (ctx.value.detail) send({ type: 'SELECT_TIME', time: target.time })
  else send({ type: 'SET_DETAIL', detail: true, time: target.time })
}
/** «Seguir en directo» y un intervalo fijo se excluyen. */
function onSetLiveRefresh(value: boolean) {
  if (value && ctx.value.range) onExitRange()
  else send({ type: 'SET_LIVE_REFRESH', value })
}

// buffering → paused automático (frame 0 objetivo listo): si el usuario
// pidió play, arranca sola en cuanto termina de bufferear
watch(() => animSnapshot.value.value, (state) => {
  if (state === 'paused' && pendingAutoPlay.value) {
    pendingAutoPlay.value = false
    animSend({ type: 'PLAY' })
  }
})

// reconstruye el pool si los frames seleccionados cambian 
watch(() => animFrames.value, (frames) => {
  animSend({ type: 'SET_FRAMES', count: frames?.length ?? 0, startIndex: activeFrameIndex.value })
}, { immediate: true })

// stepping/select manuales mientras la animación está pausada: mantener el
// índice de animación sincronizado para que "play" retome desde ahí
watch(() => ctx.value.time, () => {
  if (!animationEngaged.value || animSnapshot.value.matches('playing')) return
  const idx = animFrames.value?.findIndex(r => r.vol_time === ctx.value.time) ?? 0
  animSend({ type: 'SEEK', index: Math.max(0, idx) })
})

const animCurrentVolTime = computed(() => animFrames.value?.[activeFrameIndex.value]?.vol_time ?? ctx.value.time)
// vol_times de la ventana, en el orden del pool: el chrome del GIF sella cada
// frame con SU hora, no con la del volumen en reposo (F7.3)
const animFrameTimes = computed(() => animFrames.value?.map(f => f.vol_time) ?? null)
// resalta el frame realmente mostrado en la barra: el de animación mientras
// está enganchada (aunque en pausa — la URL no se toca hasta pausar), si no
// el de timelineCurrent de siempre
const sliderCurrent = computed(() => animationEngaged.value ? animCurrentVolTime.value : timelineCurrent.value)

// ── Overlays de fenómenos + VWP (F4) ─────────────────────────────────────
// overlayMachine arranca idle sin fetch (SSR-safe); la activación llega por
// los watchers post-mount. El vol_time efectivo mostrado es el del pool en
// animación y el del raster resuelto en estático.
const { snapshot: overlaySnapshot, send: overlaySend } = useActor(
  overlayMachine.provide({
    actors: {
      fetchTimes: fromPromise(async ({ input }) => {
        const query = { site: input.site, day: input.day }
        const [phen, vwp] = await Promise.all([
          $fetch<string[]>('/api/phenomena/times', { query }),
          $fetch<string[]>('/api/vwp/times', { query }),
        ])
        return { phen, vwp }
      }),
      fetchPhenomena: fromPromise(async ({ input }) =>
        $fetch<Phenomenon[]>('/api/phenomena', {
          query: { site: input.site, vol_time: input.volTime },
        }),
      ),
      fetchSeries: fromPromise(async ({ input }) =>
        $fetch<Phenomenon[]>('/api/phenomena/series', {
          query: { site: input.site, cell_id: input.cellId },
        }),
      ),
      fetchVwp: fromPromise(async ({ input }) => {
        const entries = await Promise.all(
          input.volTimes.map(async t => [
            t,
            await $fetch<VwpLevel[]>('/api/vwp', { query: { site: input.site, vol_time: t } }),
          ] as const),
        )
        return Object.fromEntries(entries)
      }),
      fetchWindTimes: fromPromise(async ({ input }) =>
        $fetch<WindGridMeta[]>('/api/wind/times', {
          query: { site: input.site, day: input.day, level: input.level },
        }),
      ),
      // JSON u/v directo de R2 (como los COGs) — validado antes de animar
      fetchWindGrid: fromPromise(async ({ input }): Promise<WindGridFile> => {
        const { meta } = input
        if (!meta.wind_url) throw new Error('origen R2 sin configurar (wind_url null)')
        const res = await fetch(meta.wind_url)
        if (!res.ok) throw new Error(`viento ${meta.r2_key}: HTTP ${res.status}`)
        return zWindGridFile.parse(await res.json())
      }),
      fetchLightningTimes: fromPromise(async ({ input }) =>
        $fetch<LightningBucketMeta[]>('/api/lightning/times', {
          query: { site: input.site, day: input.day },
        }),
      ),
      // ficheros de cubo directo de R2 (batch) — validados antes de animar
      fetchLightningBuckets: fromPromise(
        async ({ input }): Promise<Record<string, LightningBucketFile>> => {
          const entries = await Promise.all(
            input.metas.map(async (meta: LightningBucketMeta) => {
              if (!meta.lightning_url) {
                throw new Error('origen R2 sin configurar (lightning_url null)')
              }
              const res = await fetch(meta.lightning_url)
              if (!res.ok) throw new Error(`rayos ${meta.r2_key}: HTTP ${res.status}`)
              return [meta.r2_key!, zLightningBucketFile.parse(await res.json())] as const
            }),
          )
          return Object.fromEntries(entries)
        },
      ),
    },
  }),
  { input: { site: initialRoute.site, day: dayInitial } },
)
const overlayCtx = computed(() => overlaySnapshot.value.context)

const displayedVolTime = computed(() =>
  animationEngaged.value ? animCurrentVolTime.value : raster.value?.vol_time ?? null,
)

// ── Anotaciones del mapa (F7.2) ─────────────────────────────────────────
// La máquina es pura: la persistencia entra como acción inyectada, igual que
// syncQuery en viewerMachine. Fuera de la URL a propósito (excepción a D23
// documentada en la decisión 40).
const { snapshot: annotationSnapshot, send: annotationSend } = useActor(
  annotationMachine.provide({
    actions: { persist: (_, bySite) => saveAnnotations(bySite) },
  }),
  { input: { site: initialRoute.site } },
)
const annotationCtx = computed(() => annotationSnapshot.value.context)
const annotationDrawing = computed(() => annotationSnapshot.value.matches('drawing'))
const siteAnnotations = computed(() => annotationsOf(annotationCtx.value))
/** null apaga las interacciones de dibujo en RadarMap */
const annotationTool = computed<AnnotationKind | null>(() =>
  annotationDrawing.value ? annotationCtx.value.tool : null,
)

onMounted(() => {
  // casos: datos fijos, nada que seguir
  if (casosOnly) send({ type: 'SET_LIVE_REFRESH', value: false })
  // localStorage no existe en SSR: la colección entra tras montar, igual que
  // las prefs de display
  annotationSend({ type: 'LOADED', bySite: loadAnnotations() })
})

watch(() => ctx.value.site, site => annotationSend({ type: 'SITE_CHANGED', site }))

function onAnnotationAdd(annotation: Annotation) {
  annotationSend({ type: 'ADD', annotation })
}

function onAnnotationUpdate(annotation: Annotation) {
  annotationSend({ type: 'UPDATE', annotation })
}

// ── Feedback ────────────────────────────────────────────────────────────
const {
  snapshot: feedbackSnapshot,
  send: feedbackSend,
  ctx: feedbackCtx,
  switchTab: onFeedbackSwitchTab,
  submit: onFeedbackSubmit,
  mapContext: feedbackMapContext,
  showNudge,
} = useFeedbackActor(() => ({
  site: ctx.value.site,
  product: ctx.value.product,
  volTime: displayedVolTime.value,
  layers: ctx.value.layers,
  panel: ctx.value.panel,
  windLevel: ctx.value.windLevel,
  baseMap: ctx.value.base,
}))

// frame anterior del día al mostrado — define la ventana de observación
// del overlay de rayos (D31); null (primer frame / fuera del día cargado)
// → la máquina cae al fallback de 600 s
function prevDayVolTime(volTime: string | null): string | null {
  if (volTime === null) return null
  const idx = dayTimes.value.indexOf(volTime)
  return idx > 0 ? dayTimes.value[idx - 1]! : null
}

onMounted(() => {
  overlaySend({
    type: 'SET_TIME',
    volTime: displayedVolTime.value,
    prevVolTime: prevDayVolTime(displayedVolTime.value),
  })
  overlaySend({
    type: 'SET_ACTIVE',
    layers: ctx.value.layers,
    panel: ctx.value.panel,
    windLevel: ctx.value.windLevel,
  })
  if (ctx.value.cell !== null) overlaySend({ type: 'SELECT_CELL', cellId: ctx.value.cell })
})
watch([() => ctx.value.site, () => ctx.value.day], ([site, day]) => {
  overlaySend({ type: 'SET_SCOPE', site, day })
})
// durante reproducción, overlays (fenómenos/VWP) no siguen cada frame — solo
// el raster (y ahora viento/satélite) anima; al pausar, resincroniza pasados
// unos segundos (ver OVERLAY_RESUME_DELAY_MS)
let overlayResumeTimer: ReturnType<typeof setTimeout> | null = null
watch(displayedVolTime, (volTime) => {
  if (animPlaying.value) return
  overlaySend({ type: 'SET_TIME', volTime, prevVolTime: prevDayVolTime(volTime) })
})
watch(animPlaying, (playing) => {
  if (overlayResumeTimer) {
    clearTimeout(overlayResumeTimer)
    overlayResumeTimer = null
  }
  if (playing) return
  overlayResumeTimer = setTimeout(() => {
    overlayResumeTimer = null
    overlaySend({
      type: 'SET_TIME',
      volTime: displayedVolTime.value,
      prevVolTime: prevDayVolTime(displayedVolTime.value),
    })
  }, OVERLAY_RESUME_DELAY_MS)
})
onBeforeUnmount(() => {
  if (overlayResumeTimer) clearTimeout(overlayResumeTimer)
})
watch(
  [() => ctx.value.layers, () => ctx.value.panel, () => ctx.value.windLevel],
  ([layers, panel, windLevel]) => {
    overlaySend({ type: 'SET_ACTIVE', layers, panel, windLevel })
  },
)
watch(() => ctx.value.cell, cellId => overlaySend({ type: 'SELECT_CELL', cellId }))

// filas del volumen casado, filtradas por capas activas (el mapa no decide)
const overlayPhenomena = computed(() => {
  const rows = overlayCtx.value.phenomena
  if (!rows || ctx.value.layers.length === 0) return null
  const wantCells = ctx.value.layers.includes('cells')
  const wantMeso = ctx.value.layers.includes('meso')
  return rows.filter(p =>
    (p.kind === 'storm_cell' && wantCells) || (p.kind === 'meso' && wantMeso),
  )
})
// el volumen de fenómenos mostrado no es (necesariamente) el del raster
const overlayJoinInfo = computed(() => {
  if (ctx.value.layers.length === 0) return null
  if (overlaySnapshot.value.matches({ frame: 'noData' })) {
    return overlayCtx.value.joined === null
      ? 'Sin datos de celdas cerca de este instante.'
      : 'Sin fenómenos detectados en este volumen.'
  }
  if (overlaySnapshot.value.matches({ frame: 'error' })) {
    return `Error consultando fenómenos: ${overlayCtx.value.frameError}`
  }
  return null
})

// ── Capa de viento (GFS 10 m) ────────────────────────────────────────────
// El grid ya casado lo publica la máquina; null = capa limpia (off/noData).
const windGridShown = computed(() =>
  ctx.value.layers.includes('wind') ? overlayCtx.value.windGrid : null,
)
const windInfo = computed(() => {
  if (!ctx.value.layers.includes('wind')) return null
  const s = overlaySnapshot.value
  if (s.matches({ wind: 'error' })) {
    return t('status.wind.error', { detail: overlayCtx.value.windError })
  }
  if (s.matches({ wind: 'noData' })) return t('status.wind.noDataFrame')
  const meta = overlayCtx.value.windTimes?.find(
    w => w.valid_time === overlayCtx.value.windJoined,
  )
  if (!meta) return null
  // '10m' es el nivel por defecto (único ingerido en producción) — no se
  // repite en la etiqueta, que ya se lee en el <select> de nivel
  const levelSuffix = meta.level === '10m' ? '' : ` · ${t(`layers.wind.levels.${meta.level}`)}`
  return t('status.wind.gfs', {
    cycle: meta.cycle_time.slice(11, 13),
    forecastHour: String(meta.forecast_hour).padStart(3, '0'),
    valid: meta.valid_time.slice(11, 16),
    levelSuffix,
  })
})

// ── Capa de rayos (GLM) ──────────────────────────────────────────────────
// Los strikes ya normalizados a la ventana del frame los publica la
// máquina; null = capa limpia (off/noData).
const lightningStrikesShown = computed(() =>
  ctx.value.layers.includes('lightning') ? overlayCtx.value.lightningStrikes : null,
)
const lightningInfo = computed(() => {
  if (!ctx.value.layers.includes('lightning')) return null
  const s = overlaySnapshot.value
  if (s.matches({ lightning: 'error' })) {
    return t('status.lightning.error', { detail: overlayCtx.value.lightningError })
  }
  if (s.matches({ lightning: 'noData' })) {
    return t('status.lightning.noDataFrame')
  }
  const strikes = overlayCtx.value.lightningStrikes
  if (strikes === null) return null
  return strikes.length === 0
    ? t('status.lightning.emptyFrame')
    : t('status.lightning.countFrame', { n: strikes.length }, strikes.length)
})

function onToggleLayer(layer: OverlayLayerId) {
  send({ type: 'TOGGLE_LAYER', layer })
}

// espaciados de los overlays de referencia (#21): pref local en clave propia;
// SSR usa los defaults y el cliente carga lo guardado al montar
const refSpacing = ref<ReferenceSpacing>({
  ringStep: REFERENCE_DEFAULTS.ringStep,
  radialStep: REFERENCE_DEFAULTS.radialStep,
  gridStep: REFERENCE_DEFAULTS.gridStep,
})
onMounted(() => {
  refSpacing.value = loadSpacing()
})
function onSelectReferenceStep(kind: 'rings' | 'radials' | 'grid', value: number) {
  const key = kind === 'rings' ? 'ringStep' : kind === 'radials' ? 'radialStep' : 'gridStep'
  refSpacing.value = saveSpacing({ [key]: value })
}

function onSelectWindLevel(event: Event) {
  send({ type: 'SELECT_WIND_LEVEL', level: (event.target as HTMLSelectElement).value as WindLevel })
}

function onToggleCellTrack(cellId: string, kind: 'past' | 'future') {
  send({ type: 'TOGGLE_CELL_TRACK', cellId, kind })
}

const EDITABLE_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA'])
function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target && EDITABLE_TAGS.has(target.tagName)) return
  // El mapa es focusable (accesibilidad) y OL panea con las flechas. Sin este
  // guard un ArrowLeft con el foco en el mapa paneaba Y retrocedía de frame.
  // El dueño de las flechas es quien tiene el foco, no la página.
  // `/` abre el buscador de radares (D62). Antes del guard del mapa: no es
  // una tecla que OL prometa, y con el foco en el mapa se espera que funcione
  // igual que en cualquier buscador de la web.
  if (event.key === '/' && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    radarChip.value?.openPicker()
    return
  }
  // El mapa es focusable (accesibilidad) y OL panea con las flechas. Sin este
  // guard un ArrowLeft con el foco en el mapa paneaba Y retrocedía de frame.
  // El dueño de las flechas es quien tiene el foco, no la página.
  if (target?.closest('[role="application"]')) return
  if (event.key === 'ArrowLeft') onTimelineStep(-1)
  else if (event.key === 'ArrowRight') onTimelineStep(1)
  // Espacio reproduce/pausa. Si el foco está en un botón, el navegador ya lo
  // usa para activarlo: ahí no se toca, o un Espacio haría dos cosas.
  else if (event.key === ' ' && target?.tagName !== 'BUTTON') {
    event.preventDefault()
    onToggleAnimation()
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const cursorLabel = computed(() => {
  const cursor = ctx.value.cursor
  if (!cursor) return null
  if (cursor.rangeFolded) return 'RF'
  if (cursor.level === null) return null
  // leyenda y cursor comparten conversión (D28): mostrar km/h en uno y kt
  // en la otra sería mentir en una de las dos superficies
  const converted = convertRasterValue(cursor.value ?? 0, productDef.value?.unit ?? '', ctx.value.units)
  return `${converted.value.toFixed(1)} ${converted.unit}`
})

const cursorLatLonLabel = computed(() => {
  const cursor = ctx.value.cursor
  if (!cursor) return null
  return `${cursor.lat.toFixed(4)}, ${cursor.lon.toFixed(4)}`
})

const volTimeParts = computed(() =>
  raster.value ? formatFullParts(raster.value.vol_time, ctx.value.clock) : null,
)

// identidad del producto tal como la lee alguien que recibe la imagen fuera
// de la app: nombre legible + mnemónico (F7)
const productLabel = useProductLabel()
const exportProductName = computed(() =>
  productDef.value ? `${productLabel(productDef.value, '')} (${productDef.value.mnemonic})` : String(ctx.value.product),
)

// GOES no tiene vol_time propio (WMS en vivo): usa el mismo vol_time del
// raster mostrado — coherente con currentDisplayTime() en RadarMap.vue.
const satTimeLabel = computed(() =>
  ctx.value.sat && displayedVolTime.value
    ? formatFull(displayedVolTime.value, ctx.value.clock)
    : null,
)

function onSelectSite(site: string) {
  send({ type: 'SELECT_SITE', site })
}
function onSelectProduct(product: number) {
  send({ type: 'SELECT_PRODUCT', product })
}
function onOpacityInput(event: Event) {
  send({ type: 'SET_OPACITY', value: Number((event.target as HTMLInputElement).value) })
}
function onSelectBase(base: BaseMapId) {
  send({ type: 'SELECT_BASE', base })
}
function onToggleSmooth(event: Event) {
  send({ type: 'SET_PREF', patch: { smooth: (event.target as HTMLInputElement).checked } })
}
function onSelectSmoothRadius(event: Event) {
  send({ type: 'SET_PREF', patch: { smoothRadius: Number((event.target as HTMLSelectElement).value) as 1 | 2 | 4 | 8 } })
}
function onToggleShowPalette(event: Event) {
  send({ type: 'SET_PREF', patch: { showPalette: (event.target as HTMLInputElement).checked } })
}
function onToggleSatellite() {
  send({ type: 'TOGGLE_SATELLITE' })
}
function onSelectSatVariant(event: Event) {
  send({ type: 'SELECT_SAT_VARIANT', variant: (event.target as HTMLSelectElement).value as 'vis' | 'ir' })
}
function onSatOpacityInput(event: Event) {
  send({ type: 'SET_SAT_OPACITY', value: Number((event.target as HTMLInputElement).value) })
}
</script>

<template>
  <div class="lm-screen relative flex w-screen overflow-hidden bg-lm-canvas text-lm-text" :class="{ 'lm-with-range': ctx.range }">
    <SeoIntro :heading="seo.heading" :paragraphs="seo.paragraphs" />
    <div class="relative min-w-0 flex-1 overflow-hidden">
      <PrefsDialog
        ref="prefsDialog"
        :coverage="ctx.coverage"
        :units="ctx.units"
        :clock="ctx.clock"
        @set-pref="send({ type: 'SET_PREF', patch: $event })"
      />

      <AlertsDialog
        ref="alertsDialog"
        :radars="radars ?? []"
        :site-id="ctx.site"
        :map-center="() => radarMap?.center() ?? null"
      />

      <ExportDialog
        ref="exportDialog"
        :handle="radarMap"
        :site="ctx.site"
        :site-name="radar?.icao && radar.icao !== ctx.site ? radar.icao : null"
        :product-name="exportProductName"
        :product-slug="productDef?.mnemonic ?? ctx.product"
        :palette="ctx.showPalette ? (productDef?.palette ?? null) : null"
        :vol-time="displayedVolTime"
        :clock="ctx.clock"
        :units="ctx.units"
        :base="ctx.base"
        :sat-enabled="ctx.sat"
        :natural-earth="['coast', 'borders', 'rivers'].some(l => ctx.layers.includes(l as never))"
        :frame-times="animFrameTimes"
      />

      <ArchivePickerDialog
        ref="archiveDialog"
        :load="loadArchive"
        :range="ctx.range"
        :clock="ctx.clock"
        :hide-live="casosOnly"
        @apply="onApplyRange"
        @exit="onExitRange"
      />

      <TimelineMenu
        ref="timelineMenu"
        :animation-frames="ctx.animationFrames"
        :speed="animSpeed"
        :live-refresh="ctx.liveRefresh && !casosOnly"
        :hide-live="casosOnly"
        @set-pref="send({ type: 'SET_PREF', patch: $event })"
        @speed="onSpeedChange"
        @set-live-refresh="onSetLiveRefresh"
      />

      <FeedbackDialog
        :open="feedbackCtx.dialogOpen"
        :active-tab="feedbackCtx.activeTab"
        :profile="feedbackCtx.identity.profile"
        :items="feedbackCtx.items"
        :map-context="feedbackMapContext"
        :submitting="feedbackSnapshot.matches({ form: 'submitting' })"
        :submission-error="feedbackCtx.submissionError"
        @close="feedbackSend({ type: 'CLOSE_DIALOG' })"
        @switch-tab="onFeedbackSwitchTab"
        @submit="onFeedbackSubmit"
        @mark-read="feedbackSend({ type: 'MARK_READ' })"
      />

      <FeedbackNudge
        v-if="showNudge"
        @open="feedbackSend({ type: 'NUDGE_ACTION', action: 'open' })"
        @later="feedbackSend({ type: 'NUDGE_ACTION', action: 'later' })"
        @never="feedbackSend({ type: 'NUDGE_ACTION', action: 'never' })"
      />

      <ClientOnly>
        <RadarMap
          v-if="radar"
          ref="radarMap"
          :radar="radar"
          :raster="raster"
          :center-on="mapCenter"
          :frames="animFrames"
          :active-frame="activeFrameIndex"
          :anim-playing="animPlaying"
          :product-def="productDef"
          :opacity="ctx.opacity"
          :base-map="ctx.base"
          :show-coverage="ctx.coverage"
          :phenomena="overlayPhenomena"
          :selected-cell="ctx.cell"
          :show-past-all="ctx.layers.includes('trackPast')"
          :show-future-all="ctx.layers.includes('trackFuture')"
          :past-cell-ids="ctx.pastCells"
          :future-cell-ids="ctx.futureCells"
          :sat-enabled="ctx.sat"
          :sat-variant="ctx.satVariant"
          :sat-opacity="ctx.satOpacity"
          :wind-grid="windGridShown"
          :lightning-strikes="lightningStrikesShown"
          :smooth="ctx.smooth"
          :smooth-radius="ctx.smoothRadius"
          :show-coast="ctx.layers.includes('coast')"
          :show-borders="ctx.layers.includes('borders')"
          :show-rivers="ctx.layers.includes('rivers')"
          :show-rings="ctx.layers.includes('rings')"
          :show-radials="ctx.layers.includes('radials')"
          :show-grid="ctx.layers.includes('grid')"
          :rings-step="refSpacing.ringStep"
          :radials-step="refSpacing.radialStep"
          :grid-step="refSpacing.gridStep"
          :units="ctx.units"
          :annotations="siteAnnotations"
          :annotation-tool="annotationTool"
          :annotation-color="annotationCtx.color"
          :annotation-text="annotationCtx.pendingText"
          @annotation-add="onAnnotationAdd"
          @annotation-update="onAnnotationUpdate"
          @select-cell="send({ type: 'SELECT_CELL', cellId: $event })"
          @cursor="send({ type: 'CURSOR_MOVE', sample: $event })"
          @map-point="onMapPoint"
          @raster-error="send({ type: 'COG_ERROR', message: $event })"
          @frame-ready="animSend({ type: 'FRAME_READY', index: $event })"
          @frame-error="(i, message) => animSend({ type: 'FRAME_FAILED', index: i, message })"
          @move-end="animSend({ type: 'MOVE_END' })"
        />
      </ClientOnly>


      <!-- plano demo: etiqueta fija «no oficial NWS» (D19, puerta de F4) -->
      <NotOfficialBadge v-if="demoJob" :back-href="demoHref" />

      <!-- el modal de VCP lo abre también la tarjeta del punto (D62) -->
      <VcpInfoModal ref="vcpInfoModal" :vcp="raster?.vcp ?? null" />

      <!-- identidad + estado del raster activo (D36): reemplaza el header fijo
           + el primer bloque del aside izquierdo -->
      <RadarProductChip
        ref="radarChip"
        :radars="ctx.radars"
        :site="ctx.site"
        :raster-products="rasterProducts"
        :product="ctx.product"
        :product-def="productDef"
        :radar="radar"
        :radars-error="radarsError"
        :raster-fetch-error="rasterFetchError"
        :raster-empty="rasterEmpty"
        :raster="raster"
        :archived="ctx.range !== null"
        :vol-time-parts="volTimeParts"
        :cog-error="ctx.cogError"
        :cursor-label="cursorLabel"
        :cursor-lat-lon-label="cursorLatLonLabel"
        :units="ctx.units"
        :domains="mosaicDomains ?? []"
        :recent="recentSites"
        :mosaic-path="mosaicPath"
        :details-open="detailsOpen"
        @update:details-open="detailsOpen = $event"
        @select-site="onSelectSite"
        @select-product="onSelectProduct"
      />

      <AnnotationBar
        v-if="annotationDrawing"
        :tool="annotationCtx.tool"
        :color="annotationCtx.color"
        :text="annotationCtx.pendingText"
        :count="siteAnnotations.length"
        @set-tool="annotationSend({ type: 'SET_TOOL', tool: $event })"
        @set-color="annotationSend({ type: 'SET_COLOR', color: $event })"
        @set-text="annotationSend({ type: 'SET_TEXT', text: $event })"
        @undo="annotationSend({ type: 'UNDO' })"
        @clear="annotationSend({ type: 'CLEAR' })"
        @close="annotationSend({ type: 'DISABLE' })"
      />

      <LegendCard
        v-if="productDef"
        :collapsed="!ctx.showPalette"
        :palette="productDef.palette"
        :units="ctx.units"
        :with-words="isReflectivity(productDef)"
        :title="exportProductName"
        @toggle="send({ type: 'SET_PREF', patch: { showPalette: !ctx.showPalette } })"
      />

      <MapZoomControls :handle="radarMap" :shifted="!!ctx.panel" />

      <!-- Hoja inferior (D62): la del tiempo, o la del punto tocado mientras
           esté abierta. Las dos ocupan el mismo sitio y compiten por el
           pulgar, así que se excluyen. -->
      <div
        class="pointer-events-none absolute bottom-0 left-0 right-0 z-10 md:bottom-2 md:right-5"
        :class="productDef && !ctx.showPalette ? 'md:left-20' : 'lm-timebar-dock md:left-[400px]'"
      >
        <NearbyNotice
          v-if="nearbySite"
          :site-id="nearbySite"
          @change="nearbySite = null; radarChip?.openPicker()"
        />
        <div v-if="mapPoint" class="pointer-events-auto">
          <MapPointCard
            :sample="mapPoint"
            :product-def="productDef"
            :raster="raster"
            :radar="radar"
            :units="ctx.units"
            :vol-time-label="volTimeParts?.time ?? null"
            @close="mapPoint = null"
            @animate="onAnimateHere"
            @share="onShare"
            @vcp-info="vcpInfoModal?.open()"
          />
        </div>
        <div v-else class="pointer-events-auto">
          <p
            v-if="timelineFetchError"
            data-testid="timeline-error"
            role="alert"
            class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float"
          >
            {{ t('status.timeline.error', { detail: timelineFetchError }) }}
          </p>
          <div
            v-else-if="timelineEmpty"
            data-testid="timeline-empty"
            role="status"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm text-lm-text-muted shadow-lm-float"
          >
            <p>{{ ctx.range ? t('archive.gone') : t('status.timeline.empty') }}</p>
            <button
              type="button"
              data-testid="archive-open"
              class="min-h-lm-touch rounded-lm-md border border-lm-border px-3 font-semibold text-lm-text hover:bg-lm-surface-muted"
              @click="archiveDialog?.open()"
            >
              {{ ctx.range ? t('archive.pickOther') : t('archive.title') }}
            </button>
          </div>
          <TimeSheet
            v-else-if="timelineReady"
            :times="timelineTimes"
            :current="sliderCurrent"
            :gaps="timelineGaps"
            :can-prev="canStepPrev"
            :can-next="canStepNext"
            :clock="ctx.clock"
            :playing="animPlaying"
            :hide-live="casosOnly"
            :speed="animSpeed"
            :palette="productDef?.palette ?? null"
            :show-palette="ctx.showPalette"
            :units="ctx.units"
            :with-words="isReflectivity(productDef)"
            :collapsed="timebarCollapsed"
            :range="ctx.range"
            :range-times="dayTimes"
            :thinned="rangeThinned"
            :detail="ctx.detail"
            @toggle-collapsed="onToggleTimebar"
            @pointerdown="holdTimebar"
            @focusin="holdTimebar"
            @mouseenter="hoverTimebar(true)"
            @mouseleave="hoverTimebar(false)"
            @select="onTimelineSelect"
            @step="onTimelineStep"
            @toggle="onToggleAnimation"
            @menu="timelineMenu?.open()"
            @archive="archiveDialog?.open()"
            @exit-range="onExitRange"
            @update:detail="onSetDetail"
            @move-window="onMoveWindow"
          />
        </div>
      </div>
    </div>

    <!-- panel de Datos (D37): mismo hueco/patrón de dock que LayersMenu
         (hermano flex a la derecha, doble ancho), mutuamente excluyente —
         openPanel() en LayersMenu.vue cierra su dock al abrir un tab de
         Datos; sus pills flotantes se ocultan con :panel-open más abajo. -->
    <DataModal
      :panel="ctx.panel"
      :phenomena="overlayCtx.phenomena"
      :joined="overlayCtx.joined"
      :selected-cell="ctx.cell"
      :past-cell-ids="ctx.pastCells"
      :future-cell-ids="ctx.futureCells"
      :series="overlayCtx.series"
      :series-error="overlayCtx.seriesError"
      :vwp-profiles="overlayCtx.vwpProfiles"
      :vwp-window="overlayCtx.vwpWindow"
      :vwp-joined="overlayCtx.vwpJoined"
      :vwp-error="overlayCtx.vwpError"
      :vwp-empty="overlaySnapshot.matches({ vwp: 'empty' })"
      :units="ctx.units"
      :clock="ctx.clock"
      @close="onDataModalClose"
      @update:panel="onDataModalUpdatePanel"
      @select-cell="send({ type: 'SELECT_CELL', cellId: $event })"
      @toggle-past-track="onToggleCellTrack($event, 'past')"
      @toggle-future-track="onToggleCellTrack($event, 'future')"
    />

    <!-- menú de capas (D36) + panel acoplado a la derecha (D37): en md+ el
         panel es un hermano flex real (no overlay) que empuja el mapa a la
         izquierda achicando el wrapper .flex-1 de arriba — RadarMap ya
         resuelves el resize con su ResizeObserver (ver RadarMap.vue). En
         mobile sigue siendo overlay full-screen (sin lugar para correr el
         mapa en una pantalla angosta). -->
    <LayersMenu
      :demo="demoJob"
      :base="ctx.base"
      :panel-open="!!ctx.panel"
      :has-palette="!!productDef"
      :opacity="ctx.opacity"
      :smooth="ctx.smooth"
      :smooth-radius="ctx.smoothRadius"
      :show-palette="ctx.showPalette"
      :animation-engaged="animationEngaged"
      :sat="ctx.sat"
      :sat-variant="ctx.satVariant"
      :sat-opacity="ctx.satOpacity"
      :sat-time-label="satTimeLabel"
      :layers="ctx.layers"
      :wind-level="ctx.windLevel"
      :wind-info="windInfo"
      :units="ctx.units"
      :rings-step="refSpacing.ringStep"
      :radials-step="refSpacing.radialStep"
      :grid-step="refSpacing.gridStep"
      :lightning-info="lightningInfo"
      :overlay-join-info="overlayJoinInfo"
      :unread-feedback-count="feedbackCtx.unreadCount"
      @select-reference-step="onSelectReferenceStep"
      @select-base="onSelectBase"
      @opacity-input="onOpacityInput"
      @toggle-smooth="onToggleSmooth"
      @select-smooth-radius="onSelectSmoothRadius"
      @toggle-show-palette="onToggleShowPalette"
      @toggle-satellite="onToggleSatellite"
      @select-sat-variant="onSelectSatVariant"
      @sat-opacity-input="onSatOpacityInput"
      @toggle-layer="onToggleLayer"
      @select-wind-level="onSelectWindLevel"
      @open-panel="send({ type: 'SELECT_PANEL', panel: $event })"
      @open-prefs="prefsDialog?.open()"
      @open-alerts="alertsDialog?.open()"
      @open-export="exportDialog?.open()"
      @share="onShare"
      @open-annotations="annotationSend({ type: 'ENABLE' })"
      @open-feedback="feedbackSend({ type: 'OPEN_DIALOG' })"
    />
  </div>
</template>
