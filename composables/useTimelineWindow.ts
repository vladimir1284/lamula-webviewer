// Qué observaciones dibuja la barra de tiempo, compartido por el visor de un
// radar y el de mosaico. Nunca más de MAX_BAR_FRAMES (D65):
//
//   sin intervalo   las últimas `frames` hasta un ancla que solo se mueve si
//                   el usuario se sale de la ventana (comportamiento de D28)
//   intervalo       todas si caben; si no, Resumen (repartidas en el tiempo)
//                   o Detalle (consecutivas alrededor de la que se ve)
//
// La misma ventana alimenta la pista y el pool de animación.
import { computed, shallowRef, watch } from 'vue'
import type { ArchiveRange } from '../utils/timeline/archive'
import { detailStart, MAX_BAR_FRAMES, overviewIndices } from '../utils/timeline/archive'

interface Options<T> {
  /** serie cargada, ascendente: el día o el intervalo completo */
  rows: () => T[]
  time: () => string | null
  range: () => ArchiveRange | null
  detail: () => boolean
  frames: () => number
  timeOf: (row: T) => string
}

export function useTimelineWindow<T extends { r2_key: string }>(options: Options<T>) {
  const { rows, time, range, detail, frames, timeOf } = options
  const view = shallowRef<T[]>([]) as { value: T[] }

  /** sin intervalo: última fila de la ventana */
  let anchor: { idx: number, key: string } | null = null
  /** Detalle: primera fila del tramo */
  let start: string | null = null
  /** Resumen: observación incluida a mano porque el reparto no la traía */
  let pin: string | null = null
  let scope = ''
  /** Detalle: tramo pedido desde el navegador, a la espera de que la URL traiga
   *  su observación. Por `time` y no de inmediato: entre medias el estado aún
   *  apunta a la anterior, que arrastraría el tramo de vuelta. */
  let pending: { start: string, time: string } | null = null

  function liveWindow(list: T[], t: string | null): T[] {
    const max = Math.min(frames(), MAX_BAR_FRAMES)
    const current = list.findIndex(r => timeOf(r) === t)
    if (current !== -1) {
      const from = anchor ? Math.max(0, anchor.idx - max + 1) : 0
      const valid = anchor !== null && list[anchor.idx]?.r2_key === anchor.key
      if (!valid || current < from || current > anchor!.idx) {
        anchor = { idx: current, key: list[current]!.r2_key }
      }
    }
    const from = Math.max(0, (anchor?.idx ?? 0) - max + 1)
    return list.slice(from, from + max)
  }

  function detailWindow(list: T[], t: string | null): T[] {
    if (pending?.time === t) {
      start = pending.start
      pending = null
    }
    const current = list.findIndex(r => timeOf(r) === t)
    const prev = start === null ? -1 : list.findIndex(r => timeOf(r) === start)
    const from = detailStart(list.length, current === -1 ? Math.max(prev, 0) : current, prev === -1 ? null : prev)
    start = timeOf(list[from]!)
    return list.slice(from, from + MAX_BAR_FRAMES)
  }

  function overviewWindow(list: T[], t: string | null): T[] {
    const times = list.map(timeOf)
    let picked = overviewIndices(times, pin)
    if (t !== null && times.includes(t) && !picked.some(i => times[i] === t)) {
      pin = t
      picked = overviewIndices(times, pin)
    }
    return picked.map(i => list[i]!)
  }

  watch(
    () => [rows(), time(), range(), detail(), frames()] as const,
    ([list, t, r, wantsDetail]) => {
      const nextScope = r ? `${r.from}|${r.to}|${wantsDetail}` : 'live'
      if (nextScope !== scope) {
        scope = nextScope
        anchor = null
        start = null
        pin = null
      }
      let next: T[]
      if (list.length === 0) {
        next = []
        anchor = null
      }
      else if (!r) next = liveWindow(list, t)
      else if (list.length <= MAX_BAR_FRAMES) next = list
      else next = wantsDetail ? detailWindow(list, t) : overviewWindow(list, t)

      const same = next.length === view.value.length && next.every((row, i) => row === view.value[i])
      if (!same) view.value = next
    },
    { immediate: true },
  )

  /** hay más observaciones en el intervalo de las que caben */
  const thinned = computed(() => range() !== null && rows().length > MAX_BAR_FRAMES)

  /** Con intervalo, por dónde avanzan anterior/siguiente: lo que se ve en
   *  Resumen; todo el intervalo en Detalle (la ventana sigue al usuario). */
  function neighbor(dir: 1 | -1): string | null {
    const list = thinned.value && !detail() ? view.value : rows()
    const t = time()
    if (t === null) return null
    const times = list.map(timeOf)
    return (dir === 1 ? times.find(x => x > t) : times.findLast(x => x < t)) ?? null
  }

  /** Llamar ANTES de navegar a `time`; `start` abre el tramo que la contiene. */
  function moveTo(target: { start: string, time: string }) {
    pending = target
  }

  return { view: computed(() => view.value), thinned, neighbor, moveTo }
}
