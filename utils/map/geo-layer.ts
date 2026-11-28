// Costa, fronteras y ríos (#22): Natural Earth 1:50m recortado a la zona de
// los sitios (scripts/make-geo.mjs → public/geo/*.json, ~21 KB gzip en total).
// Una VectorLayer por tipo. El `url` de la fuente solo se consulta cuando la
// capa está visible, así que nada se descarga hasta encender el toggle y el
// primer render del radar no espera por esto. zIndex 17: sobre raster (5),
// máscara (10), viento (15) y referencia (16); bajo labels (18) y fenómenos (20).
import GeoJSON from 'ol/format/GeoJSON'
import VectorLayer from 'ol/layer/Vector'
import VectorSource from 'ol/source/Vector'
import Stroke from 'ol/style/Stroke'
import Style from 'ol/style/Style'
import type { OverlayTheme } from '#shared/overlay-theme'
import { DARK_OVERLAY_THEME } from '#shared/overlay-theme'

export const GEO_KINDS = ['coast', 'borders', 'rivers'] as const
export type GeoKind = (typeof GEO_KINDS)[number]

export const GEO_Z_INDEX = 17

const cache = new Map<string, Style>()

export function geoStyle(kind: GeoKind, theme: OverlayTheme = DARK_OVERLAY_THEME): Style {
  const key = `${theme.tone}|${kind}`
  let s = cache.get(key)
  if (!s) {
    s = new Style({
      stroke: new Stroke({
        color: kind === 'rivers' ? theme.refLineMuted : theme.refLine,
        width: kind === 'coast' ? 1.5 : 1,
        lineDash: kind === 'borders' ? [8, 4] : undefined,
      }),
    })
    cache.set(key, s)
  }
  return s
}

export function createGeoLayer(
  kind: GeoKind,
  getTheme: () => OverlayTheme,
  visible: boolean,
): VectorLayer<VectorSource> {
  return new VectorLayer({
    source: new VectorSource({
      url: `/geo/${kind}.json`,
      format: new GeoJSON({ featureProjection: 'EPSG:3857' }),
    }),
    zIndex: GEO_Z_INDEX,
    visible,
    style: () => geoStyle(kind, getTheme()),
  })
}
