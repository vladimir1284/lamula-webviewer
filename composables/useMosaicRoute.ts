// Puente ruta ⇄ mosaicViewerMachine — hermano reducido de useViewerRoute.ts
// (misma arquitectura URL-manda, decisión 18), indexado por `domain` en vez
// de `site`.
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { isBaseMapId } from '#shared/basemaps'
import { DEFAULT_WIND_LEVEL, WIND_LEVELS } from '#shared/contract'
import { isoToPath, pathToIso } from '#shared/url/time-path'
import { parseRange, rangeQueryPatch } from '../utils/timeline/archive'
import { MOSAIC_LAYERS } from '../machines/mosaic-viewer'
import type { MosaicDisplayQueryParams, MosaicLayerId, MosaicLayersQueryParams, MosaicNavigatePatch, MosaicRouteState } from '../machines/mosaic-viewer'

export const DOMAIN_RE = /^[A-Z0-9]{2,12}$/
export const MOSAIC_PRODUCT_RE = /^\d+$/
export const MOSAIC_DEFAULT_OPACITY = 0.8
export const MOSAIC_DEFAULT_SAT_OPACITY = 0.6
/** `SITE:ID` (P5/D45) — distinto del `?cell=ID` del viewer de un solo radar:
 * el cell_id del RPG es local al sitio, dos radares del dominio pueden
 * repetirlo. */
export const MOSAIC_CELL_RE = /^[A-Z0-9]{2,12}:[A-Z0-9]{1,8}$/

/** null si la ruta actual no es una ruta del mosaico o trae params inválidos */
export function parseMosaicRoute(
  route: RouteLocationNormalizedLoaded,
): MosaicRouteState | null {
  const { domain, product, time } = route.params
  if (typeof domain !== 'string' || !DOMAIN_RE.test(domain)) return null
  if (typeof product !== 'string' || !MOSAIC_PRODUCT_RE.test(product)) return null

  let timeIso: string | null = null
  if (typeof time === 'string' && time !== '') {
    timeIso = pathToIso(time)
    if (timeIso === null) return null
  }

  // intervalo del archivo (D65); inválido degrada a «sin intervalo»
  const range = parseRange(route.query.from, route.query.to)

  const rawOpacity = Number.parseFloat(String(route.query.opacity ?? ''))
  const opacity = Number.isFinite(rawOpacity) ? Math.min(1, Math.max(0, rawOpacity)) : MOSAIC_DEFAULT_OPACITY

  // ausencia = default (el overlay de cobertura siempre va encendido salvo
  // que el usuario lo apague explícitamente — D43/P4)
  const coverage = route.query.coverage !== '0'

  const rawCell = route.query.cell
  const cell = typeof rawCell === 'string' && MOSAIC_CELL_RE.test(rawCell) ? rawCell : null

  // overlays: mismo formato que el viewer de un solo radar (`?layers=`),
  // filtrado a las capas que existen acá; inválidos degradan al default
  const layers = [...new Set(
    String(route.query.layers ?? '')
      .split(',')
      .filter((l): l is MosaicLayerId => (MOSAIC_LAYERS as readonly string[]).includes(l)),
  )]

  // satélite GOES: mismos params que el viewer de un solo radar
  const sat = route.query.sat === '1'
  const satVariant = route.query.satVariant === 'vis' ? 'vis' as const : 'ir' as const
  const rawSatOpacity = Number.parseFloat(String(route.query.satOpacity ?? ''))
  const satOpacity = Number.isFinite(rawSatOpacity)
    ? Math.min(1, Math.max(0, rawSatOpacity))
    : MOSAIC_DEFAULT_SAT_OPACITY

  const rawWindLevel = route.query.windLevel
  const windLevel = typeof rawWindLevel === 'string' && (WIND_LEVELS as readonly string[]).includes(rawWindLevel)
    ? rawWindLevel as (typeof WIND_LEVELS)[number]
    : DEFAULT_WIND_LEVEL

  return {
    domain,
    product: Number(product),
    // un intervalo sin instante empieza por el principio, no en directo
    time: timeIso ?? range?.from ?? null,
    range,
    detail: range !== null && route.query.detail === '1',
    opacity,
    base: isBaseMapId(route.query.base) ? route.query.base : 'osm',
    coverage,
    cell,
    layers,
    sat,
    satVariant,
    satOpacity,
    windLevel,
  }
}

export function mosaicQueryPatch(params: MosaicDisplayQueryParams): Record<string, string | undefined> {
  return {
    opacity: params.opacity !== MOSAIC_DEFAULT_OPACITY ? String(params.opacity) : undefined,
    base: params.base !== 'osm' ? params.base : undefined,
    coverage: params.coverage ? undefined : '0',
    sat: params.sat ? '1' : undefined,
    satVariant: params.sat && params.satVariant !== 'ir' ? params.satVariant : undefined,
    satOpacity: params.sat && params.satOpacity !== MOSAIC_DEFAULT_SAT_OPACITY ? String(params.satOpacity) : undefined,
  }
}

/** ausencia = default (capas apagadas), igual que overlayQueryPatch */
export function mosaicLayersQueryPatch(params: MosaicLayersQueryParams): Record<string, string | undefined> {
  return {
    layers: params.layers.length > 0 ? params.layers.join(',') : undefined,
    windLevel: params.windLevel !== DEFAULT_WIND_LEVEL ? params.windLevel : undefined,
  }
}

export function mosaicPath(sel: { domain: string, product: number, time: string | null }): string {
  const timeSeg = sel.time === null ? '' : `/${isoToPath(sel.time)}`
  return `/mosaic/${sel.domain}/${sel.product}${timeSeg}`
}

export function useMosaicNavigate() {
  const route = useRoute()
  const router = useRouter()
  // conserva el prefijo de idioma, igual que useViewerNavigate
  const localePath = useLocalePath()
  return (patch: MosaicNavigatePatch, mode: 'push' | 'replace') => {
    const current = parseMosaicRoute(route)
    if (!current) return
    const next = { ...current, ...patch }
    const query = Object.fromEntries(
      Object.entries({ ...route.query, ...rangeQueryPatch(next.range, next.detail) }).filter(([, v]) => v !== undefined),
    )
    router[mode]({ path: localePath(mosaicPath(next)), query })
  }
}
