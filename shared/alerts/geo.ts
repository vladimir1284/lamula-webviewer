// Distancia sobre la esfera para las alertas.
//
// NOTA DE DUPLICACIÓN: la rama del rediseño (D62) trae su propio
// `shared/geo/nearest.ts` con un `haversineM` equivalente, para elegir el
// radar más cercano en la primera carga. Esto se escribió aparte a propósito
// —firmas distintas, y adivinar la de aquella rama empeoraría el merge en vez
// de evitarlo—; al mergear, colapsar las dos en `shared/geo/`.
const EARTH_RADIUS_KM = 6371.0088

export interface LatLon {
  lat: number
  lon: number
}

const toRad = (deg: number): number => (deg * Math.PI) / 180

/**
 * Haversine en kilómetros. Para los radios de interés (≤ 460 km) el error
 * esférico frente al elipsoide es de décimas de kilómetro, muy por debajo de
 * la resolución de la propia detección de celdas.
 */
export function distanceKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}
