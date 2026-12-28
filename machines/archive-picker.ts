// Selección de un intervalo del archivo (D65), al estilo de un viaje de ida y
// vuelta: el primer toque fija el inicio y el segundo, el fin. Pura: la página
// inyecta la carga de instantes disponibles. No navega ni toca el visor — lo
// elegido sale por el evento `apply` del componente y de ahí a la URL.
// Diagrama: docs/maquinas-estado.md.
import { assign, fromPromise, setup } from 'xstate'
import { naiveUtcToEpochMs } from '#shared/contract'
import type { ArchiveRange } from '../utils/timeline/archive'

export type RangeEnd = 'from' | 'to'

export type ArchivePickerEvent =
  | { type: 'OPEN', range: ArchiveRange | null }
  | { type: 'CLOSE' }
  | { type: 'RETRY' }
  /** toque en una hora: `first` y `last` son sus observaciones extremas */
  | { type: 'PICK', first: string, last: string }
  /** el usuario tocó la casilla «Desde» o «Hasta» para cambiar solo esa */
  | { type: 'EDIT', end: RangeEnd }
  /** ajuste fino: mueve un extremo una observación */
  | { type: 'NUDGE', end: RangeEnd, dir: 1 | -1 }
  /** últimas N horas del archivo; null = todo */
  | { type: 'PRESET', hours: number | null }

export interface ArchivePickerContext {
  /** instantes disponibles, ascendentes */
  times: string[]
  from: string | null
  to: string | null
  /** extremo que fijará el próximo toque; null = ya están los dos */
  active: RangeEnd | null
  error: string | null
}

function nudged(context: ArchivePickerContext, end: RangeEnd, dir: 1 | -1): string | null {
  const value = context[end]
  if (value === null) return null
  const next = context.times[context.times.indexOf(value) + dir]
  if (next === undefined) return null
  if (end === 'from' && context.to !== null && next > context.to) return null
  if (end === 'to' && context.from !== null && next < context.from) return null
  return next
}

export function canNudge(context: ArchivePickerContext, end: RangeEnd, dir: 1 | -1): boolean {
  return nudged(context, end, dir) !== null
}

export const archivePickerMachine = setup({
  types: {} as { context: ArchivePickerContext, events: ArchivePickerEvent },
  actors: {
    loadTimes: fromPromise<string[]>(async () => {
      throw new Error('loadTimes sin proveer (.provide)')
    }),
  },
}).createMachine({
  id: 'archivePicker',
  context: { times: [], from: null, to: null, active: 'from', error: null },
  initial: 'closed',
  on: {
    CLOSE: '.closed',
    // Se recarga en cada apertura: el archivo es una ventana que se desliza.
    OPEN: {
      target: '.loading',
      actions: assign(({ event }) => ({
        from: event.range?.from ?? null,
        to: event.range?.to ?? null,
        active: event.range ? null : 'from' as const,
        error: null,
      })),
    },
  },
  states: {
    closed: {},
    loading: {
      invoke: {
        src: 'loadTimes',
        onDone: [
          {
            guard: ({ event }) => event.output.length > 0,
            target: 'picking',
            // el intervalo previo puede haberse borrado en parte: se recorta a
            // lo que sigue existiendo, o se descarta si no queda nada
            actions: assign(({ context, event }) => {
              const times = event.output
              if (context.from === null || context.to === null) return { times }
              const inside = times.filter(t => t >= context.from! && t <= context.to!)
              return inside.length > 0
                ? { times, from: inside[0]!, to: inside.at(-1)! }
                : { times, from: null, to: null, active: 'from' as const }
            }),
          },
          { target: 'empty', actions: assign({ times: [], from: null, to: null }) },
        ],
        onError: {
          target: 'error',
          actions: assign({
            error: ({ event }) => event.error instanceof Error ? event.error.message : String(event.error),
          }),
        },
      },
    },
    empty: {},
    error: { on: { RETRY: 'loading' } },
    picking: {
      on: {
        PICK: {
          actions: assign(({ context, event }) => {
            const { first, last } = event
            if (context.active === 'to' && context.from !== null && last >= context.from) {
              return { to: last, active: null }
            }
            // cambiar solo el inicio conserva el fin si sigue siendo posterior
            if (context.active === 'from' && context.to !== null && first <= context.to) {
              return { from: first, active: null }
            }
            return { from: first, to: null, active: 'to' as const }
          }),
        },
        EDIT: {
          actions: assign({
            active: ({ context, event }) => event.end === 'to' && context.from === null ? 'from' : event.end,
          }),
        },
        NUDGE: {
          guard: ({ context, event }) => canNudge(context, event.end, event.dir),
          actions: assign(({ context, event }) => ({ [event.end]: nudged(context, event.end, event.dir) })),
        },
        PRESET: {
          actions: assign(({ context, event }) => {
            const to = context.times.at(-1)!
            const start = event.hours === null ? -Infinity : naiveUtcToEpochMs(to) - event.hours * 3_600_000
            return { from: context.times.find(t => naiveUtcToEpochMs(t) >= start)!, to, active: null }
          }),
        },
      },
    },
  },
})
