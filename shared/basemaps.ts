// Catálogo de mapas base (puro, sin OpenLayers): la máquina, el parseo de
// ruta y las prefs lo importan desde node (unit tests) sin arrastrar OL.
// La factoría de capas OL vive en utils/map/base-layers.ts.
//
// 'off' NO es un mapa: apaga base y labels (goldens/e2e deterministas) y por
// eso no aparece en el catálogo ni en el selector.

export const BASE_MAP_IDS = ['osm', 'carto-voyager', 'carto-positron', 'carto-dark'] as const

export type BaseMapId = (typeof BASE_MAP_IDS)[number] | 'off'

// Respaldo en español. Lo que ve el usuario sale del catálogo i18n
// (`layers.basemap.options.<id>`, F5/D52): este módulo es puro y no debe
// importar nada de Vue. Mantener ambas listas en sync al añadir un mapa base.
export const BASE_MAP_LABELS: Record<(typeof BASE_MAP_IDS)[number], string> = {
  'osm': 'OSM',
  'carto-voyager': 'CARTO Voyager',
  'carto-positron': 'CARTO Positron',
  'carto-dark': 'CARTO Oscuro',
}

export function isBaseMapId(v: unknown): v is BaseMapId {
  return v === 'off' || (BASE_MAP_IDS as readonly string[]).includes(v as string)
}

/**
 * Mapa base por defecto cuando la URL no trae `?base=`. Sin tema resuelto
 * (SSR, donde la clase `.dark` todavía no existe) es `osm`, que es el valor
 * que el repo tenía fijado desde siempre: así el HTML del servidor y el del
 * cliente coinciden y la elección por tema se aplica después de montar.
 *
 * D62: un visor claro sobre un mapa oscuro —o al revés— se lee como un error
 * de carga. Esto es solo el DEFAULT: una elección del usuario, venga de la
 * URL o de `lamula:prefs`, siempre gana.
 */
export const DEFAULT_BASE_MAP = 'osm' satisfies BaseMapId

export function defaultBaseForTheme(resolved?: 'light' | 'dark'): BaseMapId {
  return resolved === 'dark' ? 'carto-dark' : DEFAULT_BASE_MAP
}

/** Tono del fondo que cada mapa base deja bajo los overlays vectoriales. */
export type MapTone = 'dark' | 'light'

export const BASE_MAP_TONES: Record<BaseMapId, MapTone> = {
  'osm': 'light',
  'carto-voyager': 'light',
  'carto-positron': 'light',
  'carto-dark': 'dark',
  'off': 'dark', // radar sobre negro
}

export function baseMapTone(id: BaseMapId): MapTone {
  return BASE_MAP_TONES[id]
}

/**
 * Tono EFECTIVO del fondo: el satélite (IR/visible) se pinta encima del mapa
 * base y lo tapa casi por completo, así que con él activo el fondo es oscuro
 * aunque el mapa base sea claro (#20, punto 5).
 */
export function effectiveMapTone(id: BaseMapId, satelliteOn: boolean): MapTone {
  return satelliteOn ? 'dark' : baseMapTone(id)
}
