// Radares abiertos recientemente (D62), para la sección «Recientes» de la
// hoja de cambiar radar.
//
// Clave propia y no un campo más de `lamula:prefs`: es una lista que crece y
// se reordena con cada visita, mientras que las prefs son un documento
// versionado con migraciones. Mezclarlas obligaría a subir la versión del
// schema cada vez que cambie el tamaño de la lista.
//
// Igual que el resto de prefs, esto NO viaja en la URL: no es estado
// compartible (D23), es memoria de este navegador.
const KEY = 'lamula:recent-sites'

/** Cuántos se recuerdan. La hoja muestra como mucho tres. */
export const MAX_RECENT_SITES = 5

/** Puro: la lista nueva tras visitar `site`. El más reciente, primero. */
export function withRecent(current: readonly string[], site: string): string[] {
  return [site, ...current.filter(s => s !== site)].slice(0, MAX_RECENT_SITES)
}

export function loadRecentSites(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((s): s is string => typeof s === 'string').slice(0, MAX_RECENT_SITES)
  }
  catch {
    return [] // JSON corrupto → como si no hubiera historial
  }
}

export function rememberSite(site: string): string[] {
  const next = withRecent(loadRecentSites(), site)
  if (typeof localStorage === 'undefined') return next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  }
  catch {
    // cuota llena / modo privado: el historial es un lujo, no romper la UI
  }
  return next
}
