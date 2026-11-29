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
  refLabel: string
  refLabelHalo: string
}

export const DARK_OVERLAY_THEME: OverlayTheme = {
  tone: 'dark',
  outline: '#0f172a',
  coverageMarker: 'rgba(45, 212, 191, 0.9)', // teal-400
  coverageMarkerMuted: 'rgba(148, 163, 184, 0.55)', // slate-400
  coverageLabel: '#5eead4', // teal-300
  coverageLabelMuted: '#94a3b8', // slate-400
  maskFill: 'rgba(15, 23, 42, 0.1)',
  annotationHalo: 'rgba(15, 23, 42, 0.55)',
  labelHalo: '#ffffff',
  cellHalo: 'rgba(255, 255, 255, 0.95)', // el azul marino se pierde sobre fondo oscuro
  cellSelectedFill: '#ffffff',
  tvsOutline: '#ffffff',
  windStroke: 'rgba(226, 232, 240, 0.85)', // slate-200: visible sobre fondo oscuro
  refLine: 'rgba(226, 232, 240, 0.6)',
  refLineMuted: 'rgba(226, 232, 240, 0.32)',
  refLabel: '#e2e8f0',
  refLabelHalo: 'rgba(15, 23, 42, 0.85)',
}

export const LIGHT_OVERLAY_THEME: OverlayTheme = {
  tone: 'light',
  outline: '#ffffff',
  coverageMarker: 'rgba(13, 148, 136, 0.95)', // teal-600
  coverageMarkerMuted: 'rgba(100, 116, 139, 0.7)', // slate-500
  coverageLabel: '#0f766e', // teal-700
  coverageLabelMuted: '#475569', // slate-600
  maskFill: 'rgba(15, 23, 42, 0.1)',
  annotationHalo: 'rgba(255, 255, 255, 0.7)',
  labelHalo: '#ffffff',
  cellHalo: '',
  cellSelectedFill: '#fde047', // yellow-300: el blanco desaparece sobre fondo claro
  tvsOutline: '#0f172a',
  windStroke: 'rgba(15, 23, 42, 0.85)', // slate-900
  refLine: 'rgba(15, 23, 42, 0.55)',
  refLineMuted: 'rgba(15, 23, 42, 0.3)',
  refLabel: '#0f172a',
  refLabelHalo: 'rgba(255, 255, 255, 0.85)',
}

export function overlayTheme(tone: MapTone): OverlayTheme {
  return tone === 'light' ? LIGHT_OVERLAY_THEME : DARK_OVERLAY_THEME
}
