import { describe, expect, it } from 'vitest'
import { createActor, fromPromise, waitFor } from 'xstate'
import { archivePickerMachine, canNudge } from '../../machines/archive-picker'

const at = (h: number, m = 0) => `2026-07-11T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
// horas 0–9, cada 10 minutos
const TIMES = Array.from({ length: 60 }, (_, i) => at(Math.floor(i / 6), (i % 6) * 10))
const hour = (h: number) => ({ type: 'PICK' as const, first: at(h), last: at(h, 50) })

async function boot(range: { from: string, to: string } | null = null, load: () => Promise<string[]> = async () => TIMES) {
  const actor = createActor(archivePickerMachine.provide({ actors: { loadTimes: fromPromise(load) } })).start()
  actor.send({ type: 'OPEN', range })
  await waitFor(actor, s => !s.matches('loading'))
  const ctx = () => actor.getSnapshot().context
  return { actor, ctx }
}

describe('archivePickerMachine — ida y vuelta', () => {
  it('primer toque inicio, segundo fin: horas completas, extremos incluidos', async () => {
    const { actor, ctx } = await boot()
    expect(ctx().active).toBe('from')
    actor.send(hour(2))
    expect(ctx()).toMatchObject({ from: at(2), to: null, active: 'to' })
    actor.send(hour(5))
    expect(ctx()).toMatchObject({ from: at(2), to: at(5, 50), active: null })
  })

  it('la misma hora dos veces es un intervalo de una hora', async () => {
    const { actor, ctx } = await boot()
    actor.send(hour(2))
    actor.send(hour(2))
    expect(ctx()).toMatchObject({ from: at(2), to: at(2, 50) })
  })

  it('un fin anterior al inicio pasa a ser el nuevo inicio', async () => {
    const { actor, ctx } = await boot()
    actor.send(hour(5))
    actor.send(hour(2))
    expect(ctx()).toMatchObject({ from: at(2), to: null, active: 'to' })
  })

  it('el tercer toque empieza de nuevo', async () => {
    const { actor, ctx } = await boot()
    for (const h of [2, 5, 3]) actor.send(hour(h))
    expect(ctx()).toMatchObject({ from: at(3), to: null, active: 'to' })
  })

  it('editar solo «Desde» conserva «Hasta» si sigue siendo posterior', async () => {
    const { actor, ctx } = await boot({ from: at(2), to: at(5, 50) })
    actor.send({ type: 'EDIT', end: 'from' })
    actor.send(hour(4))
    expect(ctx()).toMatchObject({ from: at(4), to: at(5, 50), active: null })
    actor.send({ type: 'EDIT', end: 'from' })
    actor.send(hour(8))
    expect(ctx()).toMatchObject({ from: at(8), to: null, active: 'to' })
  })

  it('no se puede fijar el fin sin inicio', async () => {
    const { actor, ctx } = await boot()
    actor.send({ type: 'EDIT', end: 'to' })
    expect(ctx().active).toBe('from')
  })

  it('ajuste fino: una observación, sin cruzar los extremos ni salir del archivo', async () => {
    const { actor, ctx } = await boot({ from: at(0), to: at(0, 10) })
    expect(canNudge(ctx(), 'from', -1)).toBe(false)
    actor.send({ type: 'NUDGE', end: 'from', dir: 1 })
    expect(ctx().from).toBe(at(0, 10))
    expect(canNudge(ctx(), 'from', 1)).toBe(false)
    expect(canNudge(ctx(), 'to', -1)).toBe(false)
    actor.send({ type: 'NUDGE', end: 'to', dir: 1 })
    expect(ctx().to).toBe(at(0, 20))
  })

  it('los atajos cuentan desde la última observación, no desde el reloj', async () => {
    const { actor, ctx } = await boot()
    actor.send({ type: 'PRESET', hours: 3 })
    expect(ctx()).toMatchObject({ from: at(6, 50), to: at(9, 50), active: null })
    actor.send({ type: 'PRESET', hours: null })
    expect(ctx()).toMatchObject({ from: at(0), to: at(9, 50) })
  })
})

describe('archivePickerMachine — carga', () => {
  it('recorta un intervalo previo borrado en parte y descarta el borrado entero', async () => {
    const partial = await boot({ from: '2026-07-10T20:00:00', to: at(1) })
    expect(partial.ctx()).toMatchObject({ from: at(0), to: at(1), active: null })
    const gone = await boot({ from: '2026-07-10T20:00:00', to: '2026-07-10T21:00:00' })
    expect(gone.ctx()).toMatchObject({ from: null, to: null, active: 'from' })
  })

  it('sin observaciones, vacío; con fallo, error y reintento', async () => {
    const empty = await boot(null, async () => [])
    expect(empty.actor.getSnapshot().matches('empty')).toBe(true)

    let calls = 0
    const { actor, ctx } = await boot(null, async () => {
      if (calls++ === 0) throw new Error('sin red')
      return TIMES
    })
    expect(ctx().error).toBe('sin red')
    actor.send({ type: 'RETRY' })
    await waitFor(actor, s => s.matches('picking'))
  })

  it('cerrar durante la carga no reabre al llegar la respuesta', async () => {
    const actor = createActor(archivePickerMachine.provide({ actors: { loadTimes: fromPromise(async () => TIMES) } })).start()
    actor.send({ type: 'OPEN', range: null })
    actor.send({ type: 'CLOSE' })
    await new Promise(r => setTimeout(r, 5))
    expect(actor.getSnapshot().matches('closed')).toBe(true)
  })
})
