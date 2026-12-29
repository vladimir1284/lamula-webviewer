// Archivo sintético de tres días para el selector de intervalo (D65). Las
// grabaciones abarcan 13 minutos: no sirven para probar días, huecos ni
// intervalos con más observaciones de las que caben en la barra.
//
// Imita lo medido en producción (2026-12-28): hasta ~500 observaciones por día
// en AMX, con cadencia irregular según el modo de escaneo.

export interface SyntheticArchive {
  /** último instante; el archivo son las 72 h anteriores */
  end: string
  /** tramos [desde, hasta) sin datos, en horas desde el inicio */
  gaps?: [number, number][]
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 19)

export function syntheticTimes({ end, gaps = [[20, 23], [40, 40.5]] }: SyntheticArchive): string[] {
  const endMs = Date.parse(`${end}Z`)
  const startMs = endMs - 72 * 3_600_000
  const out: string[] = []
  let i = 0
  // hacia atrás desde el final, para que `end` sea siempre una observación
  for (let ms = endMs; ms >= startMs; i++) {
    const h = (ms - startMs) / 3_600_000
    if (!gaps.some(([a, b]) => h >= a && h < b)) out.push(iso(ms))
    ms -= (h > 48 ? 170 : 300) * 1000 + (i % 7) * 1000
  }
  return out.reverse()
}
