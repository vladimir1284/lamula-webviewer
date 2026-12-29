import { describe, expect, it, vi } from 'vitest'
import { createActor, fromPromise, waitFor } from 'xstate'
import type { AlertRule } from '#shared/contract'
import { type SaveInput, alertRulesMachine } from '~/machines/alert-rules'
import { newDraft } from '~/utils/alerts/rule-form'

const rule = (id: string, over: Partial<AlertRule> = {}): AlertRule =>
  ({ ...newDraft('Casa'), lat: 25, lon: -80, id, endpointHash: 'h', ...over })

function boot(initial: AlertRule[], fail: { save?: boolean, load?: boolean, remove?: boolean } = {}) {
  let rules = initial
  const save = vi.fn(async (input: SaveInput) => {
    if (fail.save) throw new Error('red')
    rules = input.id
      ? rules.map(r => (r.id === input.id ? { ...r, ...input.draft } : r))
      : [...rules, { ...input.draft, id: 'nueva', endpointHash: 'h' }]
  })
  const actor = createActor(alertRulesMachine.provide({
    actors: {
      loadRules: fromPromise(async () => {
        if (fail.load) throw new Error('red')
        return rules
      }),
      saveRule: fromPromise<unknown, SaveInput>(({ input }) => save(input)),
      deleteRule: fromPromise<unknown, { id: string }>(async ({ input }) => {
        if (fail.remove) throw new Error('red')
        rules = rules.filter(r => r.id !== input.id)
      }),
    },
  })).start()
  const at = (state: string) => waitFor(actor, s => s.matches(state as 'list'))
  return { actor, save, at, ctx: () => actor.getSnapshot().context }
}

describe('alertRulesMachine', () => {
  it('sin reglas y con borrador inicial abre el formulario; con reglas, la lista', async () => {
    const empty = boot([])
    empty.actor.send({ type: 'LOAD', firstDraft: newDraft('Mi zona') })
    await empty.at('editing')
    expect(empty.ctx()).toMatchObject({ targetId: null, draft: { name: 'Mi zona' } })

    const some = boot([rule('1')])
    some.actor.send({ type: 'LOAD', firstDraft: newDraft('Mi zona') })
    await some.at('list')
    expect(some.ctx().draft).toBeNull()
  })

  it('crear: normaliza, guarda y recarga la lista', async () => {
    const m = boot([])
    m.actor.send({ type: 'LOAD' })
    await m.at('list')
    m.actor.send({ type: 'NEW', draft: newDraft('Casa') })
    m.actor.send({ type: 'CHANGE', patch: { lat: 25, lon: -80, siteId: 'BYX' } })
    m.actor.send({ type: 'SAVE' })
    await m.at('list')
    expect(m.save).toHaveBeenCalledWith({ id: null, draft: expect.objectContaining({ lat: 25, siteId: null }) })
    expect(m.ctx().rules.map(r => r.id)).toEqual(['nueva'])
  })

  it('si guardar falla, el formulario conserva lo escrito', async () => {
    const m = boot([rule('1')], { save: true })
    m.actor.send({ type: 'LOAD' })
    await m.at('list')
    m.actor.send({ type: 'EDIT', id: '1' })
    m.actor.send({ type: 'CHANGE', patch: { name: 'Finca' } })
    m.actor.send({ type: 'SAVE' })
    await waitFor(m.actor, s => s.context.failed)
    expect(m.actor.getSnapshot().matches('editing')).toBe(true)
    expect(m.ctx().draft!.name).toBe('Finca')
  })

  it('editar no toca la regla de la lista hasta guardar', async () => {
    const m = boot([rule('1')])
    m.actor.send({ type: 'LOAD' })
    await m.at('list')
    m.actor.send({ type: 'EDIT', id: '1' })
    m.actor.send({ type: 'CHANGE', patch: { name: 'Otra' } })
    m.actor.send({ type: 'CANCEL' })
    expect(m.ctx().rules[0]!.name).toBe('Casa')
  })

  it('pausar conserva el resto de la regla tal cual, incluido lo que el formulario no muestra', async () => {
    const lightning = { ...newDraft('x').triggers, lightning: { enabled: true, minStrikes: 3 } }
    const m = boot([rule('1', { siteId: 'BYX', triggers: lightning, minIntervalS: 7 })])
    m.actor.send({ type: 'LOAD' })
    await m.at('list')
    m.actor.send({ type: 'TOGGLE', id: '1' })
    await waitFor(m.actor, s => s.matches('list') && !s.context.rules[0]!.enabled)
    expect(m.ctx().rules[0]).toMatchObject({ siteId: 'BYX', triggers: lightning, minIntervalS: 7 })
  })

  it('borrar pide confirmación, y si falla la regla sigue ahí', async () => {
    const m = boot([rule('1')])
    m.actor.send({ type: 'LOAD' })
    await m.at('list')
    m.actor.send({ type: 'ASK_DELETE', id: '1' })
    m.actor.send({ type: 'CANCEL' })
    expect(m.ctx().rules).toHaveLength(1)
    m.actor.send({ type: 'ASK_DELETE', id: '1' })
    m.actor.send({ type: 'CONFIRM_DELETE' })
    await waitFor(m.actor, s => s.matches('list') && s.context.rules.length === 0)

    const bad = boot([rule('1')], { remove: true })
    bad.actor.send({ type: 'LOAD' })
    await bad.at('list')
    bad.actor.send({ type: 'ASK_DELETE', id: '1' })
    bad.actor.send({ type: 'CONFIRM_DELETE' })
    await waitFor(bad.actor, s => s.context.failed)
    expect(bad.ctx().rules).toHaveLength(1)
  })

  it('un fallo de carga se puede reintentar, y RESET vacía desde cualquier estado', async () => {
    const m = boot([], { load: true })
    m.actor.send({ type: 'LOAD' })
    await m.at('loadFailed')
    const ok = boot([rule('1')])
    ok.actor.send({ type: 'LOAD' })
    await ok.at('list')
    ok.actor.send({ type: 'EDIT', id: '1' })
    ok.actor.send({ type: 'RESET' })
    expect(ok.actor.getSnapshot().matches('idle')).toBe(true)
    expect(ok.ctx()).toMatchObject({ rules: [], draft: null })
  })
})
