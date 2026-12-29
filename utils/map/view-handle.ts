// Capacidades de VISTA del mapa que el chrome necesita (D62): acercar,
// alejar y centrar en la ubicación del usuario.
//
// Aparte de `MapCaptureHandle` (D40) a propósito: aquel es el contrato del
// export, que vive sin saber que existe OpenLayers y se testea sin navegador.
// Mezclar aquí los botones de zoom lo ensuciaría para nada — son dos
// consumidores distintos del mismo componente.
export interface MapViewHandle {
  /** acerca (+1) o aleja (−1) un nivel, con la animación de siempre */
  zoomBy: (delta: number) => void
  /**
   * Centra el mapa en la ubicación del navegador. Pide permiso: a diferencia
   * de la primera carga (D62, que usa las cabeceras de Cloudflare sin
   * preguntar), esto es una acción explícita del usuario.
   *
   * Resuelve `false` si no hay API, si el usuario dice que no o si expira.
   */
  centerOnUser: () => Promise<boolean>
  /** Centro de lo que se ve ahora, o null si el mapa no está montado. */
  center: () => { lat: number, lon: number } | null
}

/** Tiempo máximo esperando al GPS antes de rendirse. */
export const GEOLOCATION_TIMEOUT_MS = 8000
