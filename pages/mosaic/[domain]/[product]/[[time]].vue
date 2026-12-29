<script setup lang="ts">
// Vista de mosaico multi-radar (D43/P4) — hermana reducida de
// pages/[site]/[product]/[[time]].vue: mismo patrón SSR + XState + URL
// manda, pero SIN VWP ni anotaciones (alcance recortado, ver
// machines/mosaic-viewer.ts). El export de imagen/animación sí existe
// desde D61: mismo ExportDialog, alimentado por el handle de MosaicMap. La animación (P4.1) es la del
// viewer de un solo radar: mismo animationMachine, mismo pool, misma ventana
// de frames — el pool resuelve la proyección por frame (ver MosaicMap.vue).
//
// D48: la vista usa los MISMOS componentes de chrome que el viewer de un
// solo radar — misma cinta de marca, mismo LayersMenu (`variant="mosaic"`,
// que oculta lo que no existe acá), mismo PrefsDialog, misma ventana de
// timeline de `animationFrames` muestras. Lo único propio es el chip de
// dominio y el overlay de cobertura.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useActor } from '@xstate/vue'
import { useFeedbackActor } from '../../../../composables/useFeedbackActor'
import { useSeoPage, useSeoProduct } from '../../../../composables/useSeoPage'
import { fromPromise } from 'xstate'
import type { BaseMapId } from '#shared/basemaps'
import type { OverlayLayerId } from '../../../../machines/overlay'
import type {
  LightningBucketFile,
  LightningBucketMeta,
  MosaicRasterMeta,
  Phenomenon,
  WindGridFile,
  WindGridMeta,
  WindLevel,
} from '#shared/contract'
import { zLightningBucketFile, zWindGridFile } from '#shared/contract'
import { isReflectivity, rasterProductDef } from '#shared/products'
import { mosaicLayersQueryPatch, mosaicQueryPatch, parseMosaicRoute, useMosaicNavigate } from '../../../../composables/useMosaicRoute'
import { loadPrefs, PREF_DEFAULTS, savePrefs } from '../../../../composables/useViewerPrefs'
import { useTimebar } from '../../../../composables/useTimebarVisibility'
import { useTimelineWindow } from '../../../../composables/useTimelineWindow'
import { useThemeBase } from '../../../../composables/useThemeBase'
import { animationMachine } from '../../../../machines/animation'
import { mosaicViewerMachine } from '../../../../machines/mosaic-viewer'
import type {
  MosaicDisplayQueryParams,
  MosaicLayersQueryParams,
  MosaicNavigateParams,
  MosaicPrefsParams,
} from '../../../../machines/mosaic-viewer'
import type { CoverageSite } from '../../../../utils/map/coverage-rings-layer'
import type { MapCaptureHandle } from '../../../../utils/export/types'
import type { MapViewHandle } from '../../../../utils/map/view-handle'
import { nearestWithin, WIND_JOIN_TOLERANCE_S } from '../../../../utils/overlay/join'
import {
  bucketsInWindow,
  dedupeStrikes,
  observationWindow,
  strikesInWindow,
} from '../../../../utils/overlay/lightning-join'
import { mergeWindGrids } from '../../../../utils/wind/grid'
import { formatFull, formatFullParts } from '../../../../utils/time-display'
import { dayWindow72h } from '../../../../utils/time-window'
import type { ArchiveRange } from '../../../../utils/timeline/archive'
import { loadRange } from '../../../../utils/timeline/archive'
import { computeGaps } from '../../../../utils/timeline/gaps'
import { convertRasterValue } from '../../../../utils/units'

const QUERY_SYNC_DEBOUNCE_MS = 300

definePageMeta({
  key: route => route.params.domain as string,
  validate(route) {
    const { domain, product, time } = route.params
    if (typeof domain !== 'string' || !/^[A-Z0-9]{2,12}$/.test(domain)) return false
    if (typeof product !== 'string' || !/^\d+$/.test(product)) return false
    if (typeof time === 'string' && time !== '' && !/^\d{8}T\d{6}$/.test(time)) return false
    return true
  },
})

const route = useRoute()
const localePath = useLocalePath()
const { t } = useI18n()
// sin export en esta vista todavía (P4 no lo incluye) — la ref solo existe
// porque el template la asigna a MosaicMap vía `ref="radarMap"`
// handle de captura del mapa (D61): MosaicMap.vue expone el mismo
// `MapCaptureHandle` que RadarMap.vue, así que ExportDialog funciona igual
// en las dos vistas sin saber cuál está montada
// El mapa expone dos contratos: el de captura (export, D40) y el de vista
// (zoom y ubicación, D62). La página sostiene los dos con la misma ref.
const radarMap = ref<(MapCaptureHandle & MapViewHandle) | null>(null)
const domainChip = ref<{ openPicker: () => void } | null>(null)
const prefsDialog = ref<{ open: () => void }>()
const alertsDialog = ref<{ open: () => void }>()
const exportDialog = ref<{ open: () => void }>()

// ── Feedback (mismo composable que el viewer de un solo radar, D58) ──
const {
  snapshot: feedbackSnapshot,
  send: feedbackSend,
  ctx: feedbackCtx,
  switchTab: onFeedbackSwitchTab,
  submit: onFeedbackSubmit,
  mapContext: feedbackMapContext,
  showNudge,
} = useFeedbackActor(() => ({
  view: 'mosaic',
  domain: ctx.value.domain,
  product: ctx.value.product,
  slotTime: raster.value?.slot_time ?? null,
  layers: ctx.value.layers,
  windLevel: ctx.value.windLevel,
  baseMap: ctx.value.base,
}))
const timelineMenu = ref<{ open: () => void }>()

const { data: domains, error: domainsError } = await useFetch('/api/mosaic/domains')
const { data: products } = await useFetch('/api/products')
const { data: radars } = await useFetch('/api/radars')

const initialRoute = parseMosaicRoute(route)
if (!initialRoute) {
  throw createError({ statusCode: 404, statusMessage: 'Ruta de mosaico inválida' })
}

const nowT = useState('mosaic-now', () => new Date().toISOString().slice(0, 19)).value
const tInitial = initialRoute.time ?? nowT

const { data: initialRaster, error: initialRasterError } = await useFetch<MosaicRasterMeta>(
  '/api/mosaic/rasters/closest',
  {
    key: `mosaic-closest:${initialRoute.domain}:${initialRoute.product}:${tInitial}`,
    query: { domain: initialRoute.domain, product: initialRoute.product, t: tInitial },
    watch: false,
  },
)

const dayInitial = tInitial.slice(0, 10)

/** Serie de la barra de tiempo: el día UTC, o el intervalo del archivo (D65). */
function fetchSeries(input: { domain: string, product: number, day: string, range?: ArchiveRange | null }): Promise<MosaicRasterMeta[]> {
  const loadDay = (day: string) => $fetch<MosaicRasterMeta[]>('/api/mosaic/rasters/day', {
    query: { domain: input.domain, product: input.product, day },
  })
  return input.range ? loadRange(input.range, loadDay, r => r.slot_time) : loadDay(input.day)
}

const initialRange = initialRoute.range
const { data: initialTimes, error: initialTimesError } = await useAsyncData(
  `mosaic-day:${initialRoute.domain}:${initialRoute.product}:${initialRange ? `${initialRange.from}:${initialRange.to}` : dayInitial}`,
  () => fetchSeries({ domain: initialRoute.domain, product: initialRoute.product, day: dayInitial, range: initialRange }),
)

const navigate = useMosaicNavigate()
const router = useRouter()

let queryTimer: ReturnType<typeof setTimeout> | undefined
function syncQuery(params: MosaicDisplayQueryParams) {
  clearTimeout(queryTimer)
  queryTimer = setTimeout(() => {
    const query = { ...route.query, ...mosaicQueryPatch(params) }
    router.replace({ query: Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined)) })
  }, QUERY_SYNC_DEBOUNCE_MS)
}
onBeforeUnmount(() => clearTimeout(queryTimer))

// selección de celda (P5/D45): replace inmediato, sin debounce — igual que
// SELECT_CELL en el viewer de un solo radar (D23), un click no debe sentirse
// con latencia de slider
function syncCellQuery(params: { cellId: string | null }) {
  const query = { ...route.query, cell: params.cellId ?? undefined }
  router.replace({ query: Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined)) })
}

// toggles de capa (D23): replace inmediato, sin debounce — igual que
// syncOverlayQuery en el viewer de un solo radar
function syncLayersQuery(params: MosaicLayersQueryParams) {
  const query = { ...route.query, ...mosaicLayersQueryPatch(params) }
  router.replace({ query: Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined)) })
}

const machine = mosaicViewerMachine.provide({
  actors: {
    fetchClosest: fromPromise(async ({ input }) => {
      try {
        return await $fetch<MosaicRasterMeta>('/api/mosaic/rasters/closest', {
          query: { domain: input.domain, product: input.product, t: input.t },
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
        return await $fetch<MosaicRasterMeta>(`/api/mosaic/rasters/${input.mode}`, {
          query: { domain: input.domain, product: input.product, t: input.t },
        })
      }
      catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404) return null
        throw err
      }
    }),
    // unión por sitio del dominio contra el mismo slot_time (P5/D45): reusa
    // los endpoints del viewer de un solo radar, sin API nueva. Un sitio que
    // falla o no tiene volumen en tolerancia simplemente no aporta celdas —
    // el mismo espíritu de "un radar caído no apaga el mosaico" (D43).
    fetchCells: fromPromise(async ({ input }) => {
      const dom = (domains.value ?? []).find(d => d.domain_id === input.domain)
      const siteIds = dom?.site_ids ?? []
      const day = input.t.slice(0, 10)
      const results = await Promise.allSettled(siteIds.map(async (site) => {
        const times = await $fetch<string[]>('/api/phenomena/times', { query: { site, day } })
        const joined = nearestWithin(times, input.t)
        if (joined === null) return []
        return await $fetch<Phenomenon[]>('/api/phenomena', { query: { site, vol_time: joined } })
      }))
      return results.flatMap(r => (r.status === 'fulfilled' ? r.value : []))
    }),
    // Viento (D49): el índice y el JSON u/v son POR SITIO, así que se
    // consulta cada `site_id` del dominio contra el mismo slot_time y se
    // UNEN las grillas (`mergeWindGrids`). Un sitio que falla o queda fuera
    // de tolerancia no aporta — mismo criterio que fetchCells.
    fetchWind: fromPromise(async ({ input }) => {
      const dom = (domains.value ?? []).find(d => d.domain_id === input.domain)
      const siteIds = dom?.site_ids ?? []
      const day = input.t.slice(0, 10)
      const results = await Promise.allSettled(siteIds.map(async (site) => {
        const times = await $fetch<WindGridMeta[]>('/api/wind/times', {
          query: { site, day, level: input.level },
        })
        const joined = nearestWithin(times.map(w => w.valid_time), input.t, WIND_JOIN_TOLERANCE_S)
        if (joined === null) return null
        const meta = times.find(w => w.valid_time === joined)
        if (!meta?.wind_url) return null
        const res = await fetch(meta.wind_url)
        if (!res.ok) throw new Error(`viento ${meta.r2_key}: HTTP ${res.status}`)
        return zWindGridFile.parse(await res.json()) as WindGridFile
      }))
      const grids = results.flatMap(r => (r.status === 'fulfilled' && r.value !== null ? [r.value] : []))
      return mergeWindGrids(grids)
    }),
    // Rayos (D49): cubos de 300 s por sitio que solapan la ventana
    // (slot anterior, slot], unidos y DEDUPLICADOS — dos radares vecinos
    // reciben la misma descarga del feed GLM.
    fetchLightning: fromPromise(async ({ input }) => {
      const dom = (domains.value ?? []).find(d => d.domain_id === input.domain)
      const siteIds = dom?.site_ids ?? []
      const day = input.t.slice(0, 10)
      const window = observationWindow(input.t, input.prevT)
      const results = await Promise.allSettled(siteIds.map(async (site) => {
        const buckets = await $fetch<LightningBucketMeta[]>('/api/lightning/times', {
          query: { site, day },
        })
        const metas = bucketsInWindow(buckets, window)
        return await Promise.all(metas.map(async (meta) => {
          if (!meta.lightning_url) throw new Error('origen R2 sin configurar (lightning_url null)')
          const res = await fetch(meta.lightning_url)
          if (!res.ok) throw new Error(`rayos ${meta.r2_key}: HTTP ${res.status}`)
          return zLightningBucketFile.parse(await res.json()) as LightningBucketFile
        }))
      }))
      const files = results.flatMap(r => (r.status === 'fulfilled' ? r.value : []))
      return dedupeStrikes(strikesInWindow(files, window))
    }),
  },
  actions: {
    navigate: (_, params: MosaicNavigateParams) => navigate(params.patch, params.mode),
    syncQuery: (_, params: MosaicDisplayQueryParams) => syncQuery(params),
    syncCellQuery: (_, params: { cellId: string | null }) => syncCellQuery(params),
    syncLayersQuery: (_, params: MosaicLayersQueryParams) => syncLayersQuery(params),
    persistPrefs: (_, params: MosaicPrefsParams) => savePrefs(params),
  },
})

const { snapshot, send } = useActor(machine, {
  input: {
    route: initialRoute,
    nowT,
    initialRaster: initialRaster.value ?? null,
    initialError: initialRasterError.value && initialRasterError.value.statusCode !== 404
      ? initialRasterError.value.statusMessage ?? initialRasterError.value.message
      : null,
    initialTimes: initialTimes.value ?? [],
    initialTimelineError: initialTimesError.value
      ? initialTimesError.value.statusMessage ?? initialTimesError.value.message
      : null,
  },
})

watch(
  () => route.fullPath,
  () => {
    const parsed = parseMosaicRoute(route)
    if (parsed) send({ type: 'ROUTE_CHANGED', route: parsed })
  },
)
// Panel de identidad desplegado en escritorio (D62).
const detailsOpen = ref(true)
// Móvil girado: con 390 px de alto el panel abierto tapa la barra de tiempo.
onMounted(() => {
  if (window.matchMedia('(min-width: 768px) and (max-height: 480px)').matches) detailsOpen.value = false
})

onMounted(() => {
  send({ type: 'MOUNTED' })
  // prefs de display (D28): localStorage no existe en SSR — el contexto
  // arranca con placeholders y acá entran los valores reales. Mismas claves
  // que el viewer de un solo radar: units/clock/paleta viajan entre vistas.
  const prefs = loadPrefs()
  send({
    type: 'PREFS_LOADED',
    prefs: {
      units: prefs?.units ?? PREF_DEFAULTS.units,
      clock: prefs?.clock ?? PREF_DEFAULTS.clock,
      animationFrames: prefs?.animationFrames ?? PREF_DEFAULTS.animationFrames,
      showPalette: prefs?.showPalette ?? PREF_DEFAULTS.showPalette,
    },
  })
  applyInitialBase()
  // nunca en SSR (onMounted es client-only) — evita el doble fetch
  // servidor+cliente de las capas que vengan encendidas en la URL
  send({ type: 'OVERLAY_INIT' })
})

const ctx = computed(() => snapshot.value.context)

// Mapa base por defecto (D62): `?base=` manda, debajo la elección guardada y,
// sin ninguna, el tema — también cuando cambia en caliente.
const { applyInitialBase } = useThemeBase({
  current: () => ctx.value.base,
  inUrl: () => route.query.base !== undefined,
  select: base => send({ type: 'SELECT_BASE', base }),
})
const rasterProducts = computed(() => (products.value ?? []).filter(p => p.kind === 'raster'))
const productDef = computed(() => rasterProductDef(ctx.value.product))
const raster = computed(() => (snapshot.value.matches({ raster: 'shown' }) ? ctx.value.raster : null))
const rasterEmpty = computed(() => snapshot.value.matches({ raster: 'empty' }))
const rasterFetchError = computed(() => (snapshot.value.matches({ raster: 'error' }) ? ctx.value.rasterError : null))

const currentDomain = computed(() => (domains.value ?? []).find(d => d.domain_id === ctx.value.domain) ?? null)

// SEO: mismo esquema que el viewer de un solo radar (canonical sin instante).
const seoProduct = useSeoProduct()
const seo = computed(() => {
  const product = seoProduct(ctx.value.product, products.value ?? [])
  const vars = {
    domain: currentDomain.value?.name ?? ctx.value.domain,
    product: product.name,
    sites: (currentDomain.value?.site_ids ?? []).join(', '),
  }
  const description = t('seo.mosaicDescription', vars)
  return {
    title: t('seo.mosaicTitle', vars),
    description,
    path: `/mosaic/${ctx.value.domain}/${ctx.value.product}`,
    heading: t('seo.mosaicHeading', vars),
    paragraphs: [description, product.about, t('seo.about')].filter(Boolean),
  }
})
useSeoPage(seo)
const domainSites = computed<CoverageSite[]>(() => {
  if (!currentDomain.value || !radars.value) return []
  const ids = new Set(currentDomain.value.site_ids)
  return radars.value.filter(r => ids.has(r.site_id)).map(r => ({ site_id: r.site_id, lat: r.lat, lon: r.lon }))
})
const contributingSites = computed(() => (raster.value?.contributing ?? []).map(c => c.site))
// capa de celdas apagada por defecto, igual que en el viewer de un solo
// radar (`?layers=cells`): el contexto conserva lo ya cargado para que
// reencender no refetchee, pero no se dibuja nada mientras esté apagada
const cellsShown = computed(() => (ctx.value.layers.includes('cells') ? ctx.value.cells : []))
// mismas reglas que el viewer de un solo radar: la capa apagada no dibuja,
// pero el dato queda cacheado en el contexto para no refetchear al volver
const windGridShown = computed(() => (ctx.value.layers.includes('wind') ? ctx.value.windGrid : null))
const lightningStrikesShown = computed(() =>
  ctx.value.layers.includes('lightning') ? ctx.value.lightningStrikes : null,
)
const windInfo = computed(() => {
  if (!ctx.value.layers.includes('wind')) return null
  if (snapshot.value.matches({ wind: 'error' })) return t('status.wind.error', { detail: ctx.value.windError })
  if (snapshot.value.matches({ wind: 'noData' })) return t('status.wind.noDataSlot')
  if (snapshot.value.matches({ wind: 'loading' })) return t('status.wind.loading')
  return t('status.wind.mosaicUnion')
})
const lightningInfo = computed(() => {
  if (!ctx.value.layers.includes('lightning')) return null
  if (snapshot.value.matches({ lightning: 'error' })) return t('status.lightning.error', { detail: ctx.value.lightningError })
  if (snapshot.value.matches({ lightning: 'loading' })) return t('status.lightning.loading')
  const strikes = ctx.value.lightningStrikes
  if (strikes === null) return null
  return strikes.length === 0
    ? t('status.lightning.emptySlot')
    : t('status.lightning.countSlot', { n: strikes.length }, strikes.length)
})
const satTimeLabel = computed(() =>
  ctx.value.sat && raster.value ? formatFull(raster.value.slot_time, ctx.value.clock) : null,
)

// ── Intervalo del archivo (D65) ──────────────────────────────────────────
const archiveDialog = ref<{ open: () => void }>()
/** Instantes disponibles. La ventana se ancla al `last_seen_at` más reciente de
 * los radares miembros (el dominio no tiene uno propio), leído de nuevo en cada
 * apertura: la página puede llevar horas abierta. */
async function loadArchive(): Promise<string[]> {
  const { domain, product } = ctx.value
  const ids = new Set(currentDomain.value?.site_ids ?? [])
  const lastSeen = (await $fetch('/api/radars')).filter(r => ids.has(r.site_id)).map(r => r.last_seen_at).sort().at(-1)
  if (!lastSeen) return []
  const days = await Promise.all(dayWindow72h(lastSeen).map(day =>
    $fetch<MosaicRasterMeta[]>('/api/mosaic/rasters/day', { query: { domain, product, day } })))
  return days.flat().map(r => r.slot_time)
}
const timelineEmpty = computed(() => snapshot.value.matches({ timeline: 'empty' }))
const timelineFetchError = computed(() => (snapshot.value.matches({ timeline: 'error' }) ? ctx.value.timelineError : null))
const timelineReady = computed(() =>
  snapshot.value.matches({ timeline: 'ready' }) || snapshot.value.matches({ timeline: 'refreshingTick' }),
)

// Se pliega sola a los 5 s salvo que el usuario la abra o la use; la elección
// se comparte entre el viewer de un radar y el de mosaico.
const { collapsed: timebarCollapsed, toggle: onToggleTimebar, hold: holdTimebar, hover: hoverTimebar } = useTimebar(timelineReady)
const dayTimes = computed(() => ctx.value.times.map(r => r.slot_time))

// Lo que dibuja la barra: nunca el día ni el intervalo enteros
const { view: timelineWindowMeta, thinned: rangeThinned, neighbor: rangeNeighbor, moveTo: moveWindow } = useTimelineWindow<MosaicRasterMeta>({
  rows: () => ctx.value.times,
  time: () => ctx.value.time,
  range: () => ctx.value.range,
  detail: () => ctx.value.detail,
  frames: () => ctx.value.animationFrames,
  timeOf: r => r.slot_time,
})
const timelineTimes = computed(() => timelineWindowMeta.value.map(r => r.slot_time))
const timelineGaps = computed(() => computeGaps(timelineTimes.value))
const currentIdx = computed(() => (ctx.value.time !== null ? dayTimes.value.indexOf(ctx.value.time) : -1))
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

// ── Animación (P4.1) ─────────────────────────────────────────────────────
// Calcado del viewer de un solo radar: modo estático hasta el primer play, y
// a partir de ahí MosaicMap queda en modo pool aun en pausa (el scrubbing
// reutiliza el mismo pool). La ventana de frames es `timelineWindowMeta`, la
// misma que dibuja la strip.
const ANIM_BASE_FPS = 2
const { snapshot: animSnapshot, send: animSend } = useActor(animationMachine, {
  input: { fps: ANIM_BASE_FPS, lastFrameDwellMs: 1500 },
})
const animationEngaged = ref(false)
const pendingAutoPlay = ref(false)

const animSpeed = ref(1)
function onSpeedChange(speed: number) {
  animSpeed.value = speed
  animSend({ type: 'SPEED', fps: ANIM_BASE_FPS * speed })
}

const _rawAnimFrames = computed(() => {
  if (!animationEngaged.value) return null
  return timelineWindowMeta.value.length > 0 ? timelineWindowMeta.value : null
})

// identidad por r2_key: `timelineWindowMeta` se recomputa en cada cambio de
// contexto y un array nuevo con los mismos frames rebuildearía el pool entero
const animFrames = ref<MosaicRasterMeta[] | null>(null)
watch(_rawAnimFrames, (newFrames) => {
  if (!newFrames) {
    animFrames.value = null
    return
  }
  const oldFrames = animFrames.value
  const changed = !oldFrames
    || oldFrames.length !== newFrames.length
    || newFrames.some((f, i) => f.r2_key !== oldFrames[i]!.r2_key)
  if (changed) animFrames.value = newFrames
}, { immediate: true })

const animPlaying = computed(() => animSnapshot.value.matches('playing'))

const activeFrameIndex = computed(() => {
  const frames = animFrames.value
  if (!frames || frames.length === 0) return 0
  if (animPlaying.value) return animSnapshot.value.context.index
  const idx = frames.findIndex(r => r.slot_time === ctx.value.time)
  return Math.max(0, idx)
})

function engageAnimation() {
  animationEngaged.value = true
  // el tick de refresco "en vivo" (30 s) saltaría al último slot y pisaría el
  // frame reproducido
  send({ type: 'SET_LIVE_REFRESH', value: false })
  if (animSnapshot.value.matches('paused')) animSend({ type: 'PLAY' })
  else pendingAutoPlay.value = true
}

function onToggleAnimation() {
  if (!animationEngaged.value) {
    engageAnimation()
    return
  }
  const wasPlaying = animSnapshot.value.matches('playing')
  animSend({ type: 'TOGGLE' })
  if (wasPlaying) {
    // durante el playback la URL no se toca (contrato F3); al pausar, replace
    // con el slot visible. Ese ROUTE_CHANGED es además lo que despierta a las
    // regiones cells/wind/lightning, congeladas mientras reproducía.
    const slotTime = animFrames.value?.[animSnapshot.value.context.index]?.slot_time
    if (slotTime) send({ type: 'SELECT_TIME', time: slotTime })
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
  send({ type: 'CLEAR_RANGE', now: new Date().toISOString().slice(0, 19), live: true })
}
function onSetDetail(detail: boolean) {
  send({ type: 'SET_DETAIL', detail, time: displayedSlotTime.value })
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

watch(() => animSnapshot.value.value, (state) => {
  if (state === 'paused' && pendingAutoPlay.value) {
    pendingAutoPlay.value = false
    animSend({ type: 'PLAY' })
  }
})

watch(() => animFrames.value, (frames) => {
  animSend({ type: 'SET_FRAMES', count: frames?.length ?? 0, startIndex: activeFrameIndex.value })
}, { immediate: true })

// stepping/select manual con la animación pausada: mantener el índice en sync
// para que "play" retome desde el frame visible
watch(() => ctx.value.time, () => {
  if (!animationEngaged.value || animSnapshot.value.matches('playing')) return
  const idx = animFrames.value?.findIndex(r => r.slot_time === ctx.value.time) ?? 0
  animSend({ type: 'SEEK', index: Math.max(0, idx) })
})

/** slot mostrado: frame de la animación si está enganchada, si no el raster */
const displayedSlotTime = computed(() =>
  (animationEngaged.value ? animFrames.value?.[activeFrameIndex.value]?.slot_time : null) ?? raster.value?.slot_time ?? ctx.value.time,
)

// ── Export (D61) ─────────────────────────────────────────────────────────
// Identidad del dato tal como la lee quien recibe la imagen fuera de la app:
// el dominio no es un radar, así que el nombre legible lleva la palabra
// "mosaico" — si no, un `GULF — Reflectividad` se confundiría con un sitio.
const productLabel = useProductLabel()
const exportProductName = computed(() =>
  productDef.value ? `${productLabel(productDef.value, '')} (${productDef.value.mnemonic})` : String(ctx.value.product),
)
const exportSiteName = computed(() => {
  const label = t('mosaic.badgeLabel')
  const name = currentDomain.value?.name
  return name && name !== ctx.value.domain ? `${label} · ${name}` : label
})
// vol_times de la ventana del pool, en el orden en que el driver los recorre
const animFrameTimes = computed(() => animFrames.value?.map(f => f.slot_time) ?? null)

const slotTimeParts = computed(() => (raster.value ? formatFullParts(raster.value.slot_time, ctx.value.clock) : null))

const cursor = ref<{ lon: number, lat: number, level: number | null, value: number | null, rangeFolded: boolean } | null>(null)
function onCursor(sample: typeof cursor.value) {
  cursor.value = sample
}
const cursorLabel = computed(() => {
  if (!cursor.value) return null
  if (cursor.value.rangeFolded) return 'RF'
  if (cursor.value.level === null) return null
  const converted = convertRasterValue(cursor.value.value ?? 0, productDef.value?.unit ?? '', ctx.value.units)
  return `${converted.value.toFixed(1)} ${converted.unit}`
})
const cursorLatLonLabel = computed(() => (cursor.value ? `${cursor.value.lat.toFixed(4)}, ${cursor.value.lon.toFixed(4)}` : null))

function onSelectProduct(product: number) {
  send({ type: 'SELECT_PRODUCT', product })
}
// La hoja de cambio es la MISMA que la del viewer de un solo radar (D62), así
// que desde el mosaico también se puede saltar a un radar suelto: eso es una
// navegación de ruta, no un evento de esta máquina.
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

function onSelectSite(site: string) {
  navigateTo(localePath(`/${site}/${ctx.value.product}`))
}
function onSelectBase(base: BaseMapId) {
  send({ type: 'SELECT_BASE', base })
}
function onOpacityInput(event: Event) {
  send({ type: 'SET_OPACITY', value: Number((event.target as HTMLInputElement).value) })
}
function onToggleShowPalette(event: Event) {
  send({ type: 'SET_PREF', patch: { showPalette: (event.target as HTMLInputElement).checked } })
}
function onToggleLayer(layer: OverlayLayerId) {
  // LayersMenu habla el vocabulario del viewer de un solo radar; acá existen
  // 'cells', 'wind' y 'lightning' (MOSAIC_LAYERS) — meso/trayectorias ni se
  // renderizan en variant="mosaic"
  if (layer === 'cells' || layer === 'wind' || layer === 'lightning') {
    send({ type: 'TOGGLE_LAYER', layer })
  }
}
function onSelectWindLevel(event: Event) {
  send({ type: 'SELECT_WIND_LEVEL', level: (event.target as HTMLSelectElement).value as WindLevel })
}
function onToggleSatellite() {
  send({ type: 'TOGGLE_SAT' })
}
function onSelectSatVariant(event: Event) {
  send({ type: 'SELECT_SAT_VARIANT', variant: (event.target as HTMLSelectElement).value as 'ir' | 'vis' })
}
function onSatOpacityInput(event: Event) {
  send({ type: 'SET_SAT_OPACITY', value: Number((event.target as HTMLInputElement).value) })
}
// PrefsDialog emite el patch completo de prefs; `coverage` en esta vista NO
// es una pref persistida sino estado de URL (`?coverage=0`), así que se
// desvía a TOGGLE_COVERAGE y el resto sigue el camino normal.
function onSetPref(patch: Partial<{ coverage: boolean, units: 'imperial' | 'si', clock: 'utc' | 'local', animationFrames: number, showPalette: boolean }>) {
  const { coverage, ...rest } = patch
  if (coverage !== undefined && coverage !== ctx.value.coverage) send({ type: 'TOGGLE_COVERAGE' })
  if (Object.keys(rest).length > 0) send({ type: 'SET_PREF', patch: rest })
}
function onSelectCell(cellId: string | null) {
  send({ type: 'SELECT_CELL', cellId })
}

const EDITABLE_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA'])
function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target && EDITABLE_TAGS.has(target.tagName)) return
  // El mapa es focusable (accesibilidad) y OL panea con las flechas. Sin este
  // guard un ArrowLeft con el foco en el mapa paneaba Y retrocedía de frame.
  // El dueño de las flechas es quien tiene el foco, no la página.
  if (event.key === '/' && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    domainChip.value?.openPicker()
    return
  }
  if (target?.closest('[role="application"]')) return
  if (event.key === 'ArrowLeft') onTimelineStep(-1)
  else if (event.key === 'ArrowRight') onTimelineStep(1)
  else if (event.key === ' ' && target?.tagName !== 'BUTTON') {
    event.preventDefault()
    onToggleAnimation()
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

const singleRadarPath = computed(() => {
  const first = domainSites.value[0]?.site_id
  return localePath(first ? `/${first}/${ctx.value.product}` : '/')
})
</script>

<template>
  <div class="lm-screen relative flex w-screen overflow-hidden bg-lm-canvas text-lm-text" :class="{ 'lm-with-range': ctx.range }">
    <SeoIntro :heading="seo.heading" :paragraphs="seo.paragraphs" />
    <div class="relative min-w-0 flex-1 overflow-hidden">
      <ClientOnly>
        <MosaicMap
          v-if="currentDomain"
          ref="radarMap"
          :raster="raster"
          :product-def="productDef"
          :opacity="ctx.opacity"
          :base-map="ctx.base"
          :sites="domainSites"
          :radius-m="currentDomain.radius_m"
          :contributing="contributingSites"
          :show-coverage="ctx.coverage"
          :cells="cellsShown"
          :selected-cell="ctx.selectedCell"
          :sat-enabled="ctx.sat"
          :sat-variant="ctx.satVariant"
          :sat-opacity="ctx.satOpacity"
          :wind-grid="windGridShown"
          :lightning-strikes="lightningStrikesShown"
          :frames="animFrames"
          :active-frame="activeFrameIndex"
          :anim-playing="animPlaying"
          @cursor="onCursor"
          @raster-error="send({ type: 'COG_ERROR', message: $event })"
          @select-cell="onSelectCell"
          @frame-ready="i => animSend({ type: 'FRAME_READY', index: i })"
          @frame-error="(i, message) => animSend({ type: 'FRAME_FAILED', index: i, message })"
          @move-end="animSend({ type: 'MOVE_END' })"
        />
      </ClientOnly>

      <!-- misma cinta de marca que el viewer de un solo radar (D48): no se
           toca entre vistas; el enlace de vuelta vive en el chip -->

      <MosaicDomainChip
        ref="domainChip"
        :domains="domains ?? []"
        :domain="ctx.domain"
        :raster-products="rasterProducts"
        :product="ctx.product"
        :product-def="productDef"
        :domains-error="domainsError"
        :raster-fetch-error="rasterFetchError"
        :raster-empty="rasterEmpty"
        :raster="raster"
        :slot-time-parts="slotTimeParts"
        :cog-error="ctx.cogError"
        :cursor-label="cursorLabel"
        :cursor-lat-lon-label="cursorLatLonLabel"
        :units="ctx.units"
        :radars="radars ?? []"
        :cells="cellsShown"
        :selected-cell="ctx.selectedCell"
        :single-radar-path="singleRadarPath"
        :details-open="detailsOpen"
        @update:details-open="detailsOpen = $event"
        @select-product="onSelectProduct"
        @select-site="onSelectSite"
        @select-cell="onSelectCell"
      />

      <ArchivePickerDialog
        ref="archiveDialog"
        :load="loadArchive"
        :range="ctx.range"
        :clock="ctx.clock"
        @apply="onApplyRange"
        @exit="onExitRange"
      />

      <TimelineMenu
        ref="timelineMenu"
        :animation-frames="ctx.animationFrames"
        :speed="animSpeed"
        :live-refresh="ctx.liveRefresh"
        @set-pref="onSetPref"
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

      <PrefsDialog
        ref="prefsDialog"
        :coverage="ctx.coverage"
        :units="ctx.units"
        :clock="ctx.clock"
        @set-pref="onSetPref"
      />

      <AlertsDialog
        ref="alertsDialog"
        :radars="radars ?? []"
        :map-center="() => radarMap?.center() ?? null"
      />

      <!-- mismo diálogo que el viewer de un solo radar (D61): `site` es el
           domain_id y `siteName` dice que es un mosaico -->
      <ExportDialog
        ref="exportDialog"
        :handle="radarMap"
        :site="ctx.domain"
        :site-name="exportSiteName"
        :product-name="exportProductName"
        :product-slug="productDef?.mnemonic ?? ctx.product"
        :palette="ctx.showPalette ? (productDef?.palette ?? null) : null"
        :vol-time="displayedSlotTime"
        :clock="ctx.clock"
        :units="ctx.units"
        :base="ctx.base"
        :sat-enabled="ctx.sat"
        :frame-times="animFrameTimes"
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

      <MapZoomControls :handle="radarMap" />

      <div
class="pointer-events-none absolute bottom-0 left-0 right-0 z-10 md:bottom-2 md:right-5"
        :class="productDef && !ctx.showPalette ? 'md:left-20' : 'lm-timebar-dock md:left-[400px]'">
        <div class="pointer-events-auto">
          <p v-if="timelineFetchError" data-testid="mosaic-timeline-error" role="alert" class="rounded-lm-md border border-lm-late-border bg-lm-late-soft p-3 text-lm-body-sm text-lm-late shadow-lm-float">
            {{ t('status.timeline.mosaicError', { detail: timelineFetchError }) }}
          </p>
          <div
            v-else-if="timelineEmpty"
            data-testid="mosaic-timeline-empty"
            role="status"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lm-md border border-lm-border bg-lm-surface p-3 text-lm-body-sm text-lm-text-muted shadow-lm-float"
          >
            <p>{{ ctx.range ? t('archive.gone') : t('status.timeline.mosaicEmpty') }}</p>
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
            :current="displayedSlotTime"
            :gaps="timelineGaps"
            :can-prev="canStepPrev"
            :can-next="canStepNext"
            :clock="ctx.clock"
            :playing="animPlaying"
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

    <!-- mismo menú de capas que el viewer de un solo radar (D48): el variant
         'mosaic' oculta meso/trayectorias, Tendencia/VWP, anotaciones y el
         suavizado, que no existen en esta vista -->
    <LayersMenu
      variant="mosaic"
      :base="ctx.base"
      :panel-open="false"
      :has-palette="!!productDef"
      :opacity="ctx.opacity"
      :show-palette="ctx.showPalette"
      :layers="ctx.layers"
      :sat="ctx.sat"
      :sat-variant="ctx.satVariant"
      :sat-opacity="ctx.satOpacity"
      :sat-time-label="satTimeLabel"
      :wind-level="ctx.windLevel"
      :wind-info="windInfo"
      :lightning-info="lightningInfo"
      :unread-feedback-count="feedbackCtx.unreadCount"
      @open-feedback="feedbackSend({ type: 'OPEN_DIALOG' })"
      @select-base="onSelectBase"
      @opacity-input="onOpacityInput"
      @toggle-show-palette="onToggleShowPalette"
      @toggle-layer="onToggleLayer"
      @toggle-satellite="onToggleSatellite"
      @select-sat-variant="onSelectSatVariant"
      @sat-opacity-input="onSatOpacityInput"
      @select-wind-level="onSelectWindLevel"
      @share="onShare"
      @open-prefs="prefsDialog?.open()"
      @open-alerts="alertsDialog?.open()"
      @open-export="exportDialog?.open()"
    />
  </div>
</template>
