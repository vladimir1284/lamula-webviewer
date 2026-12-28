// Máquina raíz de la página viewer (decisión 18). URL manda: la ruta entra
// como ROUTE_CHANGED (incluido back/forward) y las transiciones que cambian
// la selección navegan como efecto 'navigate'. Pura: navegación y fetch se
// inyectan vía .provide() — los tests corren con createActor sin router ni
// red. Regiones paralelas: 'raster' (frame mostrado) y 'timeline' (rasters
// del día). Diagrama: docs/maquinas-estado.md (actualizar en el mismo commit).
import type { BaseMapId } from '#shared/basemaps'
import type { Product, Radar, RasterMeta, WindLevel } from '#shared/contract'
import { assign, enqueueActions, fromPromise, setup } from 'xstate'
import { nearestTime, sameRange } from '../utils/timeline/archive'
import type { ArchiveRange } from '../utils/timeline/archive'
import type { ViewerPrefs } from '../composables/useViewerPrefs'
import type { CursorSample } from '../utils/map/cursor'
import type { OverlayLayerId, PanelId } from './overlay'

/** Lo compartible de la URL, ya parseado (ver composables/useViewerRoute.ts) */
export interface ViewerRouteState {
  site: string
  product: number
  /** ISO naive del contrato; null = vista live (sin time en el path) */
  time: string | null
  opacity: number
  base: BaseMapId
  /** capas de fenómenos activas (?layers=cells,meso — D23) */
  layers: OverlayLayerId[]
  /** panel derecho abierto (?panel=cells|trend|vwp) */
  panel: PanelId | null
  /** celda seleccionada (?cell=D4) */
  cell: string | null
  /** nivel de altura del viento (?windLevel=10m|850hPa|700hPa|500hPa —
   * ausente = DEFAULT_WIND_LEVEL, no ensucia URLs de F3/F4 intactas) */
  windLevel: WindLevel
  /** overrides individuales de trayectoria, independientes del toggle de grupo trackPast/trackFuture (?pastCells=D4,D7) */
  pastCells: string[]
  /** (?futureCells=D4,D7) */
  futureCells: string[]
  /** capa de fondo GOES (NOAA WMS) — ?sat=1&satVar=vis|ir&satOp=0..1, shareable como layers/panel/cell */
  sat: boolean
  satVariant: 'vis' | 'ir'
  satOpacity: number
  /** intervalo del archivo (?from=…&to=…, D65); null = día en curso */
  range: ArchiveRange | null
  /** con más observaciones de las que caben, ver consecutivas (?detail=1) */
  detail: boolean
}

export interface NavigatePatch {
  site?: string
  product?: number
  time?: string | null
  range?: ArchiveRange | null
  detail?: boolean
}

export interface NavigateParams {
  patch: NavigatePatch
  mode: 'push' | 'replace'
}

/** patch persistible en localStorage (composables/useViewerPrefs.ts) */
export type PrefsParams = Partial<Omit<ViewerPrefs, 'v'>>

/** preferencias de display del usuario (no compartibles — nunca en la URL) */
export type UserPrefsSlice = Pick<ViewerPrefs, 'coverage' | 'units' | 'clock' | 'animationFrames' | 'smooth' | 'smoothRadius' | 'showPalette'>

export interface ViewerInput {
  radars: Radar[]
  products: Product[]
  route: ViewerRouteState
  /** instante calculado una vez en SSR para resolver la vista live */
  nowT: string
  /** resultado del closest hecho en SSR: raster, null (404) o error */
  initialRaster: RasterMeta | null
  initialError: string | null
  /** resultado de /api/rasters/day (del día de route.time ?? nowT) hecho en SSR */
  initialTimes: RasterMeta[]
  initialTimelineError: string | null
}

export type ViewerEvent =
  | { type: 'ROUTE_CHANGED', route: ViewerRouteState }
  | { type: 'MOUNTED' }
  | { type: 'SELECT_SITE', site: string }
  | { type: 'SELECT_PRODUCT', product: number }
  /** intervalo elegido en el selector del archivo (D65) */
  | { type: 'SELECT_RANGE', range: ArchiveRange }
  /** Resumen ↔ Detalle; `time` es la observación visible, que se conserva */
  | { type: 'SET_DETAIL', detail: boolean, time: string | null }
  /** salir del intervalo hacia el dato más reciente. El reloj entra por
   * payload: la máquina no lee la hora */
  | { type: 'CLEAR_RANGE', now: string, live: boolean }
  /** checkbox "en vivo" de la barra de tiempo — true (default) mantiene un
   * loop que repide /api/rasters/day y salta siempre al último frame; se
   * apaga solo al mover el tiempo a mano o arrancar una animación */
  | { type: 'SET_LIVE_REFRESH', value: boolean }
  | { type: 'SELECT_TIME', time: string }
  | { type: 'STEP', dir: 1 | -1 }
  | { type: 'SET_OPACITY', value: number }
  /** `auto`: lo pone el tema, no el usuario — se aplica pero no se guarda */
  | { type: 'SELECT_BASE', base: BaseMapId, auto?: boolean }
  | { type: 'CURSOR_MOVE', sample: CursorSample | null }
  | { type: 'COG_ERROR', message: string }
  | { type: 'TOGGLE_LAYER', layer: OverlayLayerId }
  | { type: 'SELECT_PANEL', panel: PanelId | null }
  | { type: 'SELECT_CELL', cellId: string | null }
  | { type: 'SELECT_WIND_LEVEL', level: WindLevel }
  | { type: 'TOGGLE_CELL_TRACK', cellId: string, kind: 'past' | 'future' }
  | { type: 'PREFS_LOADED', prefs: UserPrefsSlice }
  | { type: 'SET_PREF', patch: Partial<UserPrefsSlice> }
  | { type: 'TOGGLE_SATELLITE' }
  | { type: 'SELECT_SAT_VARIANT', variant: 'vis' | 'ir' }
  | { type: 'SET_SAT_OPACITY', value: number }

interface ViewerContext {
  radars: Radar[]
  products: Product[]
  site: string
  product: number
  time: string | null
  range: ArchiveRange | null
  detail: boolean
  nowT: string
  raster: RasterMeta | null
  rasterError: string | null
  /** día UTC (YYYY-MM-DD) que la región 'timeline' tiene cargado/objetivo */
  day: string
  times: RasterMeta[]
  timelineError: string | null
  /** checkbox "en vivo" — ver SET_LIVE_REFRESH */
  liveRefresh: boolean
  /** ya se confirmó (404) que no hay frame anterior/siguiente en la serie — deshabilita el botón */
  atStart: boolean
  atEnd: boolean
  opacity: number
  base: BaseMapId
  layers: OverlayLayerId[]
  panel: PanelId | null
  cell: string | null
  windLevel: WindLevel
  pastCells: string[]
  futureCells: string[]
  sat: boolean
  satVariant: 'vis' | 'ir'
  satOpacity: number
  cursor: CursorSample | null
  cogError: string
  /** preferencias de display; los iniciales son placeholders SSR deterministas
   * (el server no conoce la zona del navegador) — los reales llegan por
   * PREFS_LOADED tras montar */
  coverage: boolean
  units: 'imperial' | 'si'
  clock: 'utc' | 'local'
  animationFrames: number
  /** suavizado de la capa raster estática (decisión 32) */
  smooth: boolean
  /** radio de suavizado, 1/2/4/8 (decisión 33) — sin efecto si smooth es false */
  smoothRadius: 1 | 2 | 4 | 8
  /** paleta de colores del raster on/off — off equivale a opacidad 0 */
  showPalette: boolean
}

/** query params de configuración de display (opacity/base/satélite) — un solo syncQuery debounced */
export interface DisplayQueryParams {
  opacity: number
  base: BaseMapId
  sat: boolean
  satVariant: 'vis' | 'ir'
  satOpacity: number
}

/** slice de la query que refleja el estado de overlays (D23) */
export interface OverlayQueryParams {
  layers: OverlayLayerId[]
  panel: PanelId | null
  cell: string | null
  windLevel: WindLevel
  pastCells: string[]
  futureCells: string[]
}

const dayOf = (iso: string) => iso.slice(0, 10)

const assignRoute = assign<ViewerContext, ViewerEvent, undefined, ViewerEvent, never>(
  ({ context, event }) => {
    const { route } = event as Extract<ViewerEvent, { type: 'ROUTE_CHANGED' }>
    // cambiar de radar/producto es una sesión nueva: el checkbox "en vivo"
    // vuelve a su default (true) en vez de arrastrar un apagado de la sesión anterior
    const identityChanged = route.site !== context.site || route.product !== context.product
    return {
      site: route.site,
      product: route.product,
      time: route.time,
      range: route.range,
      detail: route.detail,
      opacity: route.opacity,
      base: route.base,
      layers: route.layers,
      panel: route.panel,
      cell: route.cell,
      windLevel: route.windLevel,
      pastCells: route.pastCells,
      futureCells: route.futureCells,
      sat: route.sat,
      satVariant: route.satVariant,
      satOpacity: route.satOpacity,
      // un intervalo es una ventana fija: nada la sigue
      ...(route.range ? { liveRefresh: false } : identityChanged ? { liveRefresh: true } : {}),
    }
  },
)

// toda navegación deja las prefs al día (site/product/opacity — nunca
// el time, ni `base`: esa solo la escribe una elección en el selector)
const persistRouteParams = {
  type: 'persistPrefs' as const,
  params: ({ event }: { event: ViewerEvent }) => {
    const { route } = event as Extract<ViewerEvent, { type: 'ROUTE_CHANGED' }>
    return {
      site: route.site,
      product: route.product,
      opacity: route.opacity,
    }
  },
}

export const viewerMachine = setup({
  types: {} as {
    context: ViewerContext
    events: ViewerEvent
    input: ViewerInput
  },
  actors: {
    // la página provee la implementación real ($fetch); 404 → null
    fetchClosest: fromPromise<RasterMeta | null, { site: string, product: number, t: string }>(
      async () => {
        throw new Error('fetchClosest sin proveer (.provide)')
      },
    ),
    fetchDay: fromPromise<RasterMeta[], { site: string, product: number, day: string, range?: ArchiveRange }>(
      async () => {
        throw new Error('fetchDay sin proveer (.provide)')
      },
    ),
    // /api/rasters/{next,prev} — solo se llama al agotar los vecinos locales
    // de context.times (cruce de día); 404 → null (extremo real de la serie)
    fetchStep: fromPromise<
      RasterMeta | null,
      { site: string, product: number, t: string, mode: 'next' | 'prev' }
    >(async () => {
      throw new Error('fetchStep sin proveer (.provide)')
    }),
  },
  actions: {
    // efecto de navegación (router push/replace) — lo provee la página
    navigate: (_args, _params: NavigateParams) => {
      throw new Error('navigate sin proveer (.provide)')
    },
    // efectos opcionales (noop por defecto; la página los provee):
    // persistir prefs en localStorage y reflejar opacity/base en la query
    persistPrefs: (_args, _params: PrefsParams) => {},
    syncQuery: (_args, _params: DisplayQueryParams) => {},
    // reflejar toggles de overlays en la query (replace inmediato — D23)
    syncOverlayQuery: (_args, _params: OverlayQueryParams) => {},
  },
  guards: {
    /**
     * El frame pedido ya es el mostrado: materialización del vol_time
     * resuelto (replace post-closest) o cambio solo de query — sin refetch,
     * el raster no debe reparpadear.
     */
    sameFrame: ({ context }, route: ViewerRouteState) =>
      route.site === context.site
      && route.product === context.product
      && route.time !== null
      && route.time === context.raster?.vol_time,
    /** el día objetivo de la timeline no cambia — evita refetch al hacer stepping dentro del mismo día */
    sameSeries: ({ context }, route: ViewerRouteState) =>
      route.site === context.site
      && route.product === context.product
      && sameRange(route.range, context.range)
      && (route.range !== null || dayOf(route.time ?? context.nowT) === context.day),
  },
  delays: {
    // cadencia del loop "en vivo" — /api/rasters/day cachea 30s (max-age),
    // pollear más seguido solo pegaría contra el edge cache sin datos nuevos
    LIVE_REFRESH_INTERVAL: 30_000,
  },
}).createMachine({
  id: 'viewer',
  context: ({ input }) => ({
    radars: input.radars,
    products: input.products,
    site: input.route.site,
    product: input.route.product,
    time: input.route.time,
    range: input.route.range,
    detail: input.route.detail,
    nowT: input.nowT,
    raster: input.initialRaster,
    rasterError: input.initialError,
    day: dayOf(input.route.time ?? input.nowT),
    times: input.initialTimes,
    timelineError: input.initialTimelineError,
    liveRefresh: input.route.range === null,
    atStart: false,
    atEnd: false,
    opacity: input.route.opacity,
    base: input.route.base,
    layers: input.route.layers,
    panel: input.route.panel,
    cell: input.route.cell,
    windLevel: input.route.windLevel,
    pastCells: input.route.pastCells,
    futureCells: input.route.futureCells,
    sat: input.route.sat,
    satVariant: input.route.satVariant,
    satOpacity: input.route.satOpacity,
    cursor: null,
    cogError: '',
    coverage: true,
    units: 'imperial',
    clock: 'utc',
    animationFrames: 12,
    smooth: false,
    smoothRadius: 1,
    showPalette: true,
  }),
  on: {
    CURSOR_MOVE: { actions: assign({ cursor: ({ event }) => event.sample }) },
    // toggle manual del checkbox — el auto-apagado por SELECT_TIME/animación
    // vive en sus respectivos handlers, no acá
    SET_LIVE_REFRESH: { actions: assign({ liveRefresh: ({ event }) => event.value }) },
    SET_OPACITY: {
      actions: [
        assign({ opacity: ({ event }) => event.value }),
        {
          type: 'persistPrefs',
          params: ({ context, event }) => ({
            site: context.site,
            product: context.product,
            opacity: event.value,
          }),
        },
        {
          type: 'syncQuery',
          params: ({ context, event }) => ({
            opacity: event.value,
            base: context.base,
            sat: context.sat,
            satVariant: context.satVariant,
            satOpacity: context.satOpacity,
          }),
        },
      ],
    },
    // mapa base (catálogo en shared/basemaps.ts): pref personal + shareable,
    // mismo doble efecto que SET_OPACITY (persistPrefs + syncQuery)
    SELECT_BASE: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ base: event.base })
        if (!event.auto) {
          enqueue({
            type: 'persistPrefs',
            params: {
              site: context.site,
              product: context.product,
              opacity: context.opacity,
              base: event.base,
              baseExplicit: true,
            },
          })
        }
        enqueue({
          type: 'syncQuery',
          params: {
            opacity: context.opacity,
            base: event.base,
            sat: context.sat,
            satVariant: context.satVariant,
            satOpacity: context.satOpacity,
          },
        })
      }),
    },
    // capa de fondo GOES (D23-adyacente): shareable en la URL como layers/panel/cell,
    // pero NUNCA en localStorage (no es una pref personal) — de ahí que reuse
    // syncQuery (opacity/base) en vez de persistPrefs.
    TOGGLE_SATELLITE: {
      actions: enqueueActions(({ context, enqueue }) => {
        const sat = !context.sat
        enqueue.assign({ sat })
        enqueue({
          type: 'syncQuery',
          params: {
            opacity: context.opacity,
            base: context.base,
            sat,
            satVariant: context.satVariant,
            satOpacity: context.satOpacity,
          },
        })
      }),
    },
    SELECT_SAT_VARIANT: {
      actions: [
        assign({ satVariant: ({ event }) => event.variant }),
        {
          type: 'syncQuery',
          params: ({ context, event }) => ({
            opacity: context.opacity,
            base: context.base,
            sat: context.sat,
            satVariant: event.variant,
            satOpacity: context.satOpacity,
          }),
        },
      ],
    },
    SET_SAT_OPACITY: {
      actions: [
        assign({ satOpacity: ({ event }) => event.value }),
        {
          type: 'syncQuery',
          params: ({ context, event }) => ({
            opacity: context.opacity,
            base: context.base,
            sat: context.sat,
            satVariant: context.satVariant,
            satOpacity: event.value,
          }),
        },
      ],
    },
    COG_ERROR: { actions: assign({ cogError: ({ event }) => event.message }) },
    // Preferencias de display. PREFS_LOADED (post-mount, desde localStorage)
    // solo asigna — persistir aquí sería write-on-read. SET_PREF (diálogo)
    // asigna y persiste el patch exacto.
    PREFS_LOADED: {
      actions: assign(({ event }) => ({ ...event.prefs })),
    },
    SET_PREF: {
      actions: [
        assign(({ event }) => ({ ...event.patch })),
        { type: 'persistPrefs', params: ({ event }) => event.patch },
      ],
    },
    // Toggles de overlays (D23): assign optimista + replace de la query.
    // Cambios solo-query reentran por ROUTE_CHANGED y caen en sameFrame —
    // el raster no reparpadea.
    TOGGLE_LAYER: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const layers = context.layers.includes(event.layer)
          ? context.layers.filter(l => l !== event.layer)
          : [...context.layers, event.layer]
        enqueue.assign({ layers })
        enqueue({
          type: 'syncOverlayQuery',
          params: {
            layers,
            panel: context.panel,
            cell: context.cell,
            windLevel: context.windLevel,
            pastCells: context.pastCells,
            futureCells: context.futureCells,
          },
        })
      }),
    },
    SELECT_PANEL: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ panel: event.panel })
        enqueue({
          type: 'syncOverlayQuery',
          params: {
            layers: context.layers,
            panel: event.panel,
            cell: context.cell,
            windLevel: context.windLevel,
            pastCells: context.pastCells,
            futureCells: context.futureCells,
          },
        })
      }),
    },
    // click en celda (mapa o tabla): selecciona y, con el panel cerrado,
    // abre la tendencia — el gesto pide ver esa celda
    SELECT_CELL: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const panel = event.cellId !== null && context.panel === null ? 'trend' : context.panel
        enqueue.assign({ cell: event.cellId, panel })
        enqueue({
          type: 'syncOverlayQuery',
          params: {
            layers: context.layers,
            panel,
            cell: event.cellId,
            windLevel: context.windLevel,
            pastCells: context.pastCells,
            futureCells: context.futureCells,
          },
        })
      }),
    },
    // selector de altura del viento (fase 2, 0005_wind_levels.sql): un nivel
    // a la vez, mismo patrón shareable que layers/panel (URL, no localStorage)
    SELECT_WIND_LEVEL: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ windLevel: event.level })
        enqueue({
          type: 'syncOverlayQuery',
          params: {
            layers: context.layers,
            panel: context.panel,
            cell: context.cell,
            windLevel: event.level,
            pastCells: context.pastCells,
            futureCells: context.futureCells,
          },
        })
      }),
    },
    // checkbox individual de trayectoria en la tabla de celdas: independiente
    // del toggle de grupo trackPast/trackFuture (visibilidad efectiva = OR)
    TOGGLE_CELL_TRACK: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const key = event.kind === 'past' ? 'pastCells' : 'futureCells'
        const current = context[key]
        const next = current.includes(event.cellId)
          ? current.filter(id => id !== event.cellId)
          : [...current, event.cellId]
        enqueue.assign({ [key]: next })
        enqueue({
          type: 'syncOverlayQuery',
          params: {
            layers: context.layers,
            panel: context.panel,
            cell: context.cell,
            windLevel: context.windLevel,
            pastCells: key === 'pastCells' ? next : context.pastCells,
            futureCells: key === 'futureCells' ? next : context.futureCells,
          },
        })
      }),
    },
    SELECT_SITE: {
      actions: {
        type: 'navigate',
        params: ({ event }) => ({ patch: { site: event.site }, mode: 'push' as const }),
      },
    },
    SELECT_PRODUCT: {
      actions: {
        type: 'navigate',
        params: ({ event }) => ({ patch: { product: event.product }, mode: 'push' as const }),
      },
    },
    // click directo en un tick de la timeline: salto dentro del mismo día.
    // El `assign` del time es optimista: router.replace() resuelve async y
    // nuestro watcher de ruta reacciona un tick después (ROUTE_CHANGED), así
    // que sin esto un segundo evento disparado de inmediato (doble click,
    // tecla repetida) leería context.time desactualizado — confirmado con
    // un test e2e de stepping rápido por teclado.
    SELECT_TIME: {
      actions: [
        // tocar la barra de tiempo a mano apaga "en vivo" (D-checkbox): el
        // usuario está mirando un instante específico, el loop no debe pisarlo
        assign({ time: ({ event }) => event.time, liveRefresh: false }),
        {
          type: 'navigate',
          params: ({ event }) => ({ patch: { time: event.time }, mode: 'replace' as const }),
        },
      ],
    },
    // Intervalo del archivo (D65). Todo va por la URL: el ROUTE_CHANGED que
    // vuelve es quien carga. No se asigna `range` acá — la región 'timeline'
    // compara el de la ruta con el del contexto para saber si recargar.
    SELECT_RANGE: {
      actions: [
        assign({ liveRefresh: false }),
        {
          type: 'navigate',
          params: ({ event }) => ({
            patch: { time: event.range.from, range: event.range, detail: false },
            mode: 'push' as const,
          }),
        },
      ],
    },
    // un solo navigate con las dos cosas: dos seguidos partirían ambos de la
    // ruta vieja y el segundo pisaría al primero
    SET_DETAIL: {
      actions: {
        type: 'navigate',
        params: ({ context, event }) => ({
          patch: { time: event.time ?? context.time, detail: event.detail },
          mode: 'replace' as const,
        }),
      },
    },
    CLEAR_RANGE: {
      actions: [
        assign({ liveRefresh: ({ event }) => event.live, nowT: ({ event }) => event.now }),
        {
          type: 'navigate',
          params: { patch: { time: null, range: null, detail: false }, mode: 'push' as const },
        },
      ],
    },
    // vista live servida en SSR: al montar, materializa el vol_time resuelto
    MOUNTED: {
      guard: ({ context }) => context.time === null && context.raster !== null,
      actions: [
        assign({ time: ({ context }) => context.raster!.vol_time }),
        {
          type: 'navigate',
          params: ({ context }) => ({
            patch: { time: context.raster!.vol_time },
            mode: 'replace' as const,
          }),
        },
      ],
    },
    // NOTA: en una máquina paralela, un `on` a nivel raíz queda ensombrecido
    // en cuanto CUALQUIER región define su propio `on` para el mismo evento
    // (el evento se da por manejado en esa región y no burbujea). Por eso
    // ROUTE_CHANGED se maneja dentro de cada región — assignRoute corre en
    // 'raster' (primera región declarada, se ejecuta antes que 'timeline' en
    // el mismo micropaso, así 'timeline' ya lee el contexto actualizado).
  },
  type: 'parallel',
  states: {
    raster: {
      on: {
        ROUTE_CHANGED: [
          {
            guard: { type: 'sameFrame', params: ({ event }) => event.route },
            actions: [assignRoute, persistRouteParams],
          },
          {
            target: '.shown',
            guard: ({ context, event }) => {
              const { route } = event as Extract<ViewerEvent, { type: 'ROUTE_CHANGED' }>
              return route.site === context.site
                && route.product === context.product
                && route.time !== null
                && context.times.some(r => r.vol_time === route.time)
            },
            actions: [
              assignRoute,
              persistRouteParams,
              assign(({ context, event }) => {
                const { route } = event as Extract<ViewerEvent, { type: 'ROUTE_CHANGED' }>
                const targetRaster = context.times.find(r => r.vol_time === route.time)!
                return {
                  raster: targetRaster,
                  rasterError: null,
                  cogError: '',
                  cursor: null,
                  atStart: false,
                  atEnd: false,
                }
              }),
            ],
          },
          {
            target: '.loading',
            actions: [
              assignRoute,
              persistRouteParams,
              assign({ cogError: '', cursor: null, atStart: false, atEnd: false }),
            ],
          },
        ],
        // stepping: primero local sobre context.times (sin roundtrip); en
        // los extremos de la serie cargada, next/prev API cruza el día.
        // El `assign` del time es optimista (ver comentario en SELECT_TIME):
        // sin él, pulsar ←/→ dos veces seguidas antes de que el roundtrip de
        // router.replace() resuelva calcula el segundo salto desde un
        // context.time desactualizado.
        STEP: [
          {
            guard: ({ context, event }) => {
              if (context.time === null) return false
              const idx = context.times.findIndex(r => r.vol_time === context.time)
              if (idx === -1) return false
              const n = idx + event.dir
              return n >= 0 && n < context.times.length
            },
            actions: enqueueActions(({ context, event, enqueue }) => {
              const idx = context.times.findIndex(r => r.vol_time === context.time)
              const time = context.times[idx + event.dir]!.vol_time
              enqueue.assign({ time })
              enqueue({ type: 'navigate', params: { patch: { time }, mode: 'replace' } })
            }),
          },
          // extremo ya confirmado (404 previo) en esa dirección: no-op
          { guard: ({ context, event }) => (event.dir === 1 ? context.atEnd : context.atStart) },
          { guard: ({ event }) => event.dir === 1, target: '.steppingNext' },
          { target: '.steppingPrev' },
        ],
      },
      initial: 'init',
      states: {
        // estado inicial derivado del closest SSR — sin trabajo async, el
        // snapshot pre-start es idéntico en servidor y cliente (hidratación)
        init: {
          always: [
            { guard: ({ context }) => context.rasterError !== null, target: 'error' },
            { guard: ({ context }) => context.raster !== null, target: 'shown' },
            { target: 'empty' },
          ],
        },
        loading: {
          invoke: {
            src: 'fetchClosest',
            input: ({ context }) => ({
              site: context.site,
              product: context.product,
              t: context.time ?? context.nowT,
            }),
            onDone: [
              {
                guard: ({ event }) => event.output !== null,
                target: 'shown',
                actions: enqueueActions(({ context, event, enqueue }) => {
                  enqueue.assign({ raster: event.output, rasterError: null })
                  // la URL siempre refleja el frame exacto mostrado — si el
                  // time pedido (vista live, o cualquier instante que no
                  // coincida con un vol_time real) difiere del resuelto, se
                  // corrige con replace (assign optimista, ver STEP)
                  if (event.output && event.output.vol_time !== context.time) {
                    enqueue.assign({ time: event.output.vol_time })
                    enqueue({
                      type: 'navigate',
                      params: { patch: { time: event.output.vol_time }, mode: 'replace' },
                    })
                  }
                }),
              },
              { target: 'empty', actions: assign({ raster: null, rasterError: null }) },
            ],
            onError: {
              target: 'error',
              actions: assign({
                rasterError: ({ event }) =>
                  event.error instanceof Error ? event.error.message : String(event.error),
              }),
            },
          },
        },
        shown: {},
        empty: {},
        error: {},
        steppingNext: {
          invoke: {
            src: 'fetchStep',
            input: ({ context }) => ({
              site: context.site,
              product: context.product,
              t: context.time ?? context.nowT,
              mode: 'next' as const,
            }),
            onDone: [
              {
                guard: ({ event }) => event.output !== null,
                target: 'shown',
                actions: enqueueActions(({ event, enqueue }) => {
                  enqueue.assign({
                    raster: event.output,
                    rasterError: null,
                    atStart: false,
                    atEnd: false,
                    time: event.output!.vol_time,
                  })
                  enqueue({
                    type: 'navigate',
                    params: { patch: { time: event.output!.vol_time }, mode: 'replace' },
                  })
                }),
              },
              // extremo real de la serie: se queda en el frame actual, botón se deshabilita
              { target: 'shown', actions: assign({ atEnd: true }) },
            ],
            // fallo de red al pisar el extremo: degrada en silencio, se queda mostrando el frame actual
            onError: { target: 'shown' },
          },
        },
        steppingPrev: {
          invoke: {
            src: 'fetchStep',
            input: ({ context }) => ({
              site: context.site,
              product: context.product,
              t: context.time ?? context.nowT,
              mode: 'prev' as const,
            }),
            onDone: [
              {
                guard: ({ event }) => event.output !== null,
                target: 'shown',
                actions: enqueueActions(({ event, enqueue }) => {
                  enqueue.assign({
                    raster: event.output,
                    rasterError: null,
                    atStart: false,
                    atEnd: false,
                    time: event.output!.vol_time,
                  })
                  enqueue({
                    type: 'navigate',
                    params: { patch: { time: event.output!.vol_time }, mode: 'replace' },
                  })
                }),
              },
              { target: 'shown', actions: assign({ atStart: true }) },
            ],
            onError: { target: 'shown' },
          },
        },
      },
    },
    timeline: {
      on: {
        ROUTE_CHANGED: [
          {
            guard: { type: 'sameSeries', params: ({ event }) => event.route },
            // un intervalo cruza días: `day` sigue a la observación mostrada
            // porque los overlays piden su índice por día
            actions: assign({ day: ({ context, event }) => dayOf(event.route.time ?? context.nowT) }),
          },
          {
            target: '.loading',
            actions: assign({
              day: ({ context, event }) => dayOf(event.route.time ?? context.nowT),
            }),
          },
        ],
        // al prender el checkbox, saltar YA al dato más reciente en vez de
        // esperar al próximo tick del `after` de 'ready' (hasta
        // LIVE_REFRESH_INTERVAL de retraso) — sombrea el handler de la raíz
        // solo para esta región (nota XState v5 arriba)
        SET_LIVE_REFRESH: [
          {
            guard: ({ event }) => event.value,
            target: '.refreshingTick',
            actions: assign({ liveRefresh: true }),
          },
          { actions: assign({ liveRefresh: ({ event }) => event.value }) },
        ],
      },
      initial: 'init',
      states: {
        // igual que 'raster': estado inicial derivado del /api/rasters/day
        // hecho en SSR, sin trabajo async (hidratación segura)
        init: {
          always: [
            { guard: ({ context }) => context.timelineError !== null, target: 'error' },
            { guard: ({ context }) => context.times.length > 0, target: 'ready' },
            { target: 'empty' },
          ],
        },
        // refetch pasivo (cambió el día por navegación de site/product/time)
        loading: {
          invoke: {
            src: 'fetchDay',
            input: ({ context }) => ({ site: context.site, product: context.product, day: context.day, ...(context.range ? { range: context.range } : {}) }),
            onDone: [
              {
                guard: ({ event }) => event.output.length > 0,
                target: 'ready',
                actions: assign({ times: ({ event }) => event.output, timelineError: null }),
              },
              { target: 'empty', actions: assign({ times: [], timelineError: null }) },
            ],
            onError: {
              target: 'error',
              actions: assign({
                timelineError: ({ event }) =>
                  event.error instanceof Error ? event.error.message : String(event.error),
              }),
            },
          },
        },
        // checkbox "en vivo" (default true): mientras estemos acá, un `after`
        // repite el poll cada LIVE_REFRESH_INTERVAL — reenter:true en ambas
        // ramas es lo que lo hace un loop (un `after` no reentrante solo
        // dispara una vez). Con liveRefresh apagado no navega a
        // 'refreshingTick', solo se reprograma a sí mismo sin hacer nada.
        ready: {
          // Con intervalo, la observación mostrada tiene que ser una de las
          // suyas: al cambiar de producto o de radar, la más cercana al
          // instante pedido puede caer justo fuera.
          always: {
            guard: ({ context }) =>
              context.range !== null
              && context.time !== null
              && context.times.length > 0
              && !context.times.some(r => r.vol_time === context.time),
            actions: enqueueActions(({ context, enqueue }) => {
              const time = nearestTime(context.times.map(r => r.vol_time), context.time!)!
              enqueue.assign({ time })
              enqueue({ type: 'navigate', params: { patch: { time }, mode: 'replace' } })
            }),
          },
          after: {
            LIVE_REFRESH_INTERVAL: [
              { guard: ({ context }) => context.liveRefresh, target: 'refreshingTick' },
              { target: 'ready', reenter: true },
            ],
          },
        },
        empty: {},
        error: {},
        // tick del loop "en vivo": repide fetchDay del MISMO día y, si el
        // más reciente difiere del `time` MOSTRADO (no del último `times`
        // cacheado — así también cubre reactivar el checkbox tras haber
        // scrubbeado hacia atrás, donde `times` no cambió pero `time` sí),
        // salta ahí (replace) — a diferencia del viejo botón, siempre sigue
        // al más reciente mientras el checkbox esté encendido (no conserva
        // posición intermedia: si el usuario quería ver un instante fijo,
        // ya apagó el checkbox al tocar la barra)
        refreshingTick: {
          invoke: {
            src: 'fetchDay',
            input: ({ context }) => ({ site: context.site, product: context.product, day: context.day, ...(context.range ? { range: context.range } : {}) }),
            onDone: [
              {
                guard: ({ event }) => event.output.length > 0,
                target: 'ready',
                actions: enqueueActions(({ context, event, enqueue }) => {
                  const nextLast = event.output.at(-1)!.vol_time
                  enqueue.assign({ times: event.output, timelineError: null })
                  if (nextLast !== context.time) {
                    enqueue.assign({ time: nextLast })
                    enqueue({ type: 'navigate', params: { patch: { time: nextLast }, mode: 'replace' } })
                  }
                }),
              },
              { target: 'empty', actions: assign({ times: [], timelineError: null }) },
            ],
            onError: {
              target: 'error',
              actions: assign({
                timelineError: ({ event }) =>
                  event.error instanceof Error ? event.error.message : String(event.error),
              }),
            },
          },
        },
      },
    },
  },
})
