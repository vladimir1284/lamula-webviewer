// Distancia y rumbo sobre la esfera (D62). Puro, sin dependencias: lo usan la
// redirección de la raíz (radar más cercano al visitante) y la tarjeta de
// «tocar el mapa» (distancia y rumbo al radar).
//
// Esfera y no elipsoide a propósito. Lo que se decide con estos números es
// «cuál de estos radares me queda más cerca» y «a cuántos km al NE estoy»:
// el error de la aproximación esférica (≤ 0,5 %) no cambia ninguna de las
// dos respuestas, y a cambio no hace falta arrastrar proj4 al servidor.
// Donde la precisión SÍ importa —reproyectar un COG— el repo usa la AEQD
// elipsoidal del contrato, que es otra historia (D47).

/** Radio medio terrestre, en metros (IUGG). */
export const EARTH_RADIUS_M = 6_371_008.8

const RAD = Math.PI / 180

export interface LatLon { lat: number, lon: number }

/** Distancia de gran círculo, en metros. */
export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD
  const dLon = (b.lon - a.lon) * RAD
  const lat1 = a.lat * RAD
  const lat2 = b.lat * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Rumbo inicial de `from` a `to`, en grados desde el norte [0, 360). */
export function bearingDeg(from: LatLon, to: LatLon): number {
  const lat1 = from.lat * RAD
  const lat2 = to.lat * RAD
  const dLon = (to.lon - from.lon) * RAD
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

export const COMPASS_POINTS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
export type CompassPoint = (typeof COMPASS_POINTS)[number]

/**
 * Rumbo a uno de los ocho puntos cardinales. La clave es en inglés porque es
 * una clave de i18n, no texto: «NE» no se escribe igual en los dos idiomas.
 */
export function compassPoint(deg: number): CompassPoint {
  const i = Math.round(((deg % 360) + 360) % 360 / 45) % 8
  return COMPASS_POINTS[i]!
}

/**
 * El elemento más cercano al punto, o `null` si la lista viene vacía.
 * Con empate gana el primero de la lista, que es estable porque el catálogo
 * llega ordenado del servidor — sin eso, dos visitantes a la misma distancia
 * de dos radares podrían ver cosas distintas entre recargas.
 */
export function nearest<T extends LatLon>(point: LatLon, items: readonly T[]): T | null {
  let best: T | null = null
  let bestD = Number.POSITIVE_INFINITY
  for (const item of items) {
    const d = haversineM(point, item)
    if (d < bestD) {
      bestD = d
      best = item
    }
  }
  return best
}

/**
 * Coordenadas del visitante a partir de las cabeceras de geolocalización de
 * Cloudflare (Managed Transform «Add visitor location headers»). Devuelve
 * `null` si no están, si no son números o si caen fuera de rango — sin la
 * transform activada, este es el camino normal, no un error.
 */
export function clientLatLon(headers: Record<string, string | undefined>): LatLon | null {
  const lat = Number.parseFloat(headers['cf-iplatitude'] ?? '')
  const lon = Number.parseFloat(headers['cf-iplongitude'] ?? '')
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  // (0, 0) es el océano frente a Ghana y, en la práctica, el valor que deja
  // una cabecera vacía parseada con descuido. Ningún radar del catálogo está
  // ahí, así que tratarlo como «no se sabe» no pierde nada real.
  if (lat === 0 && lon === 0) return null
  return { lat, lon }
}
