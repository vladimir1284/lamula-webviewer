// Proyección AEQD radar-céntrica en servidor, para `forecast_entry`.
//
// Las posiciones de `phenomena` ya vienen en lat/lon, así que la proximidad no
// necesita proyectar nada. Lo único que sí la necesita son los tracks: el
// `attrs.forecast` del contrato son metros AEQD alrededor del radar.
//
// Aquí se usa `proj4` a secas, SIN OpenLayers ni el registro de proyecciones
// de `utils/map/projection.ts`: ese módulo es de cliente y arrastra `ol`. Se
// registra por el CONTENIDO del `proj4` del radar, que es lo que el contrato
// garantiza (radar-agnóstico, nada hardcodeado — decisión 3).
import proj4 from 'proj4'
import type { Radar } from '#shared/contract'
import type { ToLonLat } from '#shared/alerts'

const WGS84 = 'EPSG:4326'

/**
 * Convierte metros AEQD del radar a `[lon, lat]`, o null si la definición no
 * sirve. Null hace que `evaluateVolume` se salte `forecast_entry` para ese
 * sitio en vez de inventar una geometría.
 */
export function siteProjector(radar: Radar): ToLonLat | null {
  if (!radar.proj4) return null

  try {
    const forward = proj4(radar.proj4, WGS84)
    // Comprobación de humo: el origen del AEQD es el propio radar, así que
    // debe caer sobre sus coordenadas. Una definición mal formada que no
    // lance aquí daría alertas en el sitio equivocado, que es peor que
    // ninguna.
    const [lon, lat] = forward.forward([0, 0]) as [number, number]
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
    if (Math.abs(lon - radar.lon) > 0.5 || Math.abs(lat - radar.lat) > 0.5) return null

    return (xM: number, yM: number) => forward.forward([xM, yM]) as [number, number]
  }
  catch {
    return null
  }
}
