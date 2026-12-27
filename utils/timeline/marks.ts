/**
 * Marcas de hora intermedias bajo la pista del tiempo (escritorio).
 *
 * Son horas REDONDAS de reloj (11:15, 11:30…), no horas de barrido: la pista
 * es un eje de tiempo, y un eje se lee por sus marcas regulares. Así tampoco
 * dependen de cada cuánto escanee el radar ni de los huecos de ingesta.
 */

/** Pasos posibles, en minutos: todos dividen el día en partes iguales. */
const STEPS_MIN = [5, 10, 15, 30, 60, 120, 180, 360, 720] as const

/** Media anchura de una etiqueta 'HH:MM' en `text-lm-caption` (~32 px). */
const LABEL_HALF_PX = 17
/** Aire mínimo entre dos etiquetas vecinas. */
const LABEL_GAP_PX = 8
/** Distancia mínima entre centros: ancho de etiqueta más aire holgado. */
const PITCH_PX = 60

export interface TimeMarksInput {
  startMs: number
  endMs: number
  /** ancho medido de la pista; `<= 0` = sin medir (SSR, jsdom) */
  widthPx: number
  /** margen de la escala a cada lado de la pista */
  insetPx: number
  /** píxeles que ya ocupan los rótulos de los extremos, desde cada borde */
  leftPx: number
  rightPx: number
  /** desfase de la zona mostrada: redondo en ESE reloj, no en UTC */
  offsetMs: number
}

/** Epochs (ms) de las marcas que caben sin pisar los extremos ni entre sí. */
export function pickTimeMarks(input: TimeMarksInput): number[] {
  const { startMs, endMs, widthPx, insetPx, leftPx, rightPx, offsetMs } = input
  const usable = widthPx - 2 * insetPx
  const range = endMs - startMs
  if (usable <= 0 || range <= 0) return []

  const pxPerMs = usable / range
  const stepMin = STEPS_MIN.find(m => m * 60_000 * pxPerMs >= PITCH_PX)
  if (stepMin === undefined) return []

  const step = stepMin * 60_000
  const min = leftPx + LABEL_GAP_PX + LABEL_HALF_PX
  const max = widthPx - rightPx - LABEL_GAP_PX - LABEL_HALF_PX
  const out: number[] = []
  for (let ms = Math.ceil((startMs + offsetMs) / step) * step - offsetMs; ms < endMs; ms += step) {
    const x = insetPx + (ms - startMs) * pxPerMs
    if (x >= min && x <= max) out.push(ms)
  }
  return out
}
