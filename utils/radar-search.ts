// Buscador de radares. Puro, sin Vue.
//
// El catálogo identifica cada radar por su código de tres letras (`AMX`), pero
// mucha gente escribe el indicativo OACI completo (`KAMX`). El campo `icao`
// del contrato puede venir vacío, así que no basta con mirarlo: la letra
// inicial se quita aquí.
import type { Radar } from '#shared/contract'

/** Mayúsculas y solo letras o cifras: «k-amx» y «K AMX» son lo mismo. */
function normalize(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * Código sin la letra de región, o null si no la lleva. La K se quita desde la
 * primera letra, para que la lista no se vacíe a mitad de escribir. T y P
 * (Caribe y Pacífico: TJUA, PHKI) solo con el indicativo completo: antes son
 * indistinguibles del principio de un código.
 */
function withoutRegion(q: string): string | null {
  if (q.startsWith('K')) return q.slice(1)
  return q.length === 4 && /^[TP]/.test(q) ? q.slice(1) : null
}

/** Menor es mejor; null = no coincide. */
function rank(radar: Radar, q: string, bare: string | null): number | null {
  const site = normalize(radar.site_id)
  const icao = normalize(radar.icao ?? '')
  if (site === q || icao === q || site === bare) return 0
  if (site.startsWith(q)) return 1
  if (icao.startsWith(q) || (bare !== null && site.startsWith(bare))) return 2
  if (site.includes(q) || icao.includes(q)) return 3
  return null
}

/** Radares que coinciden, el mejor primero; a igualdad, el orden del catálogo. */
export function searchRadars(radars: Radar[], query: string): Radar[] {
  const q = normalize(query)
  if (!q) return radars
  const bare = withoutRegion(q)
  return radars
    .map(radar => ({ radar, rank: rank(radar, q, bare) }))
    .filter((m): m is { radar: Radar, rank: number } => m.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map(m => m.radar)
}
