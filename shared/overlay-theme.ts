// Tema de los overlays vectoriales (#20). Puro, sin OL ni Vue: cada capa
// recibe el tema como parámetro en vez de leer constantes propias, de modo
// que los neutros, halos y fills se deciden en UN sitio según el tono del
// fondo (`effectiveMapTone`). Los colores SEMÁNTICOS (meso ámbar, severo
// rojo, color por sitio del mosaico, color elegido por el usuario en una
// anotación) NO viven aquí: no cambian con el tema.
import type { MapTone } from './basemaps'

export interface OverlayTheme {
  tone: MapTone
  /** contorno oscuro/claro de marcadores y etiquetas de cobertura */
  outline: string
  coverageMarker: string
  coverageMarkerMuted: string
  coverageLabel: string
  coverageLabelMuted: string
  /** relleno de la máscara "sin dato" fuera de los radares que aportan */
  maskFill: string
  /** halo bajo el trazo y el texto de las anotaciones */
  annotationHalo: string
  /** halo de etiquetas y trayectorias de celdas */
  labelHalo: string
  /** halo bajo el trazo del icono de celda; '' = sin halo (fondo claro: el azul marino ya contrasta) */
  cellHalo: string
  /** relleno de la celda seleccionada */
  cellSelectedFill: string
  /** borde del triángulo TVS */
  tvsOutline: string
  /** partículas de viento */
  windStroke: string
  /** anillos de rango / retícula (#21) */
  refLine: string
  /** radiales de azimut: más tenues que los anillos */
  refLineMuted: string
  /** retícula lat/lon: en fondo claro compite con las líneas del propio mapa */
  refGrid: string
  refGridWidth: number
  refLabel: string
  refLabelHalo: string
}

export const DARK_OVERLAY_THEME: OverlayTheme = {
  tone: 'dark',
  outline: '#0f172a',
  // D62: el acento del sistema de diseño (índigo) sustituye al teal. No es
  // cosmética: el teal cae justo donde la escala de dBZ pone sus valores
  // bajos (cian), así que un anillo de cobertura sobre lluvia ligera se leía
  // como dato. El índigo se eligió precisamente por no existir en esa escala.
  coverageMarker: 'rgba(165, 163, 245, 0.95)', // --lm-accent (oscuro)
  coverageMarkerMuted: 'rgba(148, 163, 184, 0.55)',
  coverageLabel: '#a5a3f5',
  coverageLabelMuted: '#94a3b8',
  maskFill: 'rgba(15, 23, 42, 0.1)',
  annotationHalo: 'rgba(15, 23, 42, 0.55)',
  labelHalo: '#ffffff',
  cellHalo: 'rgba(255, 255, 255, 0.95)', // el azul marino se pierde sobre fondo oscuro
  cellSelectedFill: '#ffffff',
  tvsOutline: '#ffffff',
  windStroke: 'rgba(226, 232, 240, 0.85)', // slate-200: visible sobre fondo oscuro
  refLine: 'rgba(226, 232, 240, 0.6)',
  refLineMuted: 'rgba(226, 232, 240, 0.32)',
  refGrid: 'rgba(226, 232, 240, 0.32)',
  refGridWidth: 1,
  refLabel: '#e2e8f0',
  refLabelHalo: 'rgba(15, 23, 42, 0.85)',
}

export const LIGHT_OVERLAY_THEME: OverlayTheme = {
  tone: 'light',
  outline: '#ffffff',
  coverageMarker: 'rgba(61, 58, 184, 0.95)', // --lm-accent (claro)
  coverageMarkerMuted: 'rgba(100, 116, 139, 0.7)',
  coverageLabel: '#3d3ab8',
  coverageLabelMuted: '#475569',
  maskFill: 'rgba(15, 23, 42, 0.1)',
  annotationHalo: 'rgba(255, 255, 255, 0.7)',
  labelHalo: '#ffffff',
  cellHalo: '',
  // Amarillo y no el acento: la celda seleccionada se pinta SOBRE el raster,
  // y el índigo compite mal con los azules de dBZ bajo. El amarillo no está
  // en la escala por debajo de 35 dBZ, que es donde se mira una celda nueva.
  cellSelectedFill: '#fde047',
  tvsOutline: '#0f172a',
  windStroke: 'rgba(15, 23, 42, 0.85)', // slate-900
  refLine: 'rgba(15, 23, 42, 0.55)',
  refLineMuted: 'rgba(15, 23, 42, 0.3)',
  refGrid: 'rgba(15, 23, 42, 0.75)',
  refGridWidth: 1.5,
  refLabel: '#0f172a',
  refLabelHalo: 'rgba(255, 255, 255, 0.85)',
}

export function overlayTheme(tone: MapTone): OverlayTheme {
  return tone === 'light' ? LIGHT_OVERLAY_THEME : DARK_OVERLAY_THEME
}
