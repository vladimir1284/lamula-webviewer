// Reglas de aviso del dispositivo (D64, A2). Pura: el componente inyecta las
// llamadas a la API. No sabe nada de permisos ni de la suscripción, que son del
// navegador y viven en `usePushSubscription`.
// Diagrama: docs/maquinas-estado.md.
import { assign, fromPromise, setup } from 'xstate'
import type { AlertRule } from '#shared/contract'
import { type RuleDraft, draftOf, normalize } from '../utils/alerts/rule-form'

export type AlertRulesEvent =
  /** `firstDraft`: si no hay ninguna regla, abre el formulario con este borrador */
  | { type: 'LOAD', firstDraft?: RuleDraft }
  | { type: 'RESET' }
  | { type: 'NEW', draft: RuleDraft }
  | { type: 'EDIT', id: string }
  | { type: 'CHANGE', patch: Partial<RuleDraft> }
  | { type: 'SAVE' }
  | { type: 'CANCEL' }
  | { type: 'TOGGLE', id: string }
  | { type: 'ASK_DELETE', id: string }
  | { type: 'CONFIRM_DELETE' }

export interface AlertRulesContext {
  rules: AlertRule[]
  draft: RuleDraft | null
  /** regla en edición, por borrar o por pausar; null = una nueva */
  targetId: string | null
  firstDraft: RuleDraft | null
  /** la última escritura falló: el formulario o la lista siguen como estaban */
  failed: boolean
}

export interface SaveInput { id: string | null, draft: RuleDraft }

const missing = (name: string) => async (): Promise<never> => {
  throw new Error(`${name} sin proveer (.provide)`)
}

export const alertRulesMachine = setup({
  types: {} as { context: AlertRulesContext, events: AlertRulesEvent },
  actors: {
    loadRules: fromPromise<AlertRule[]>(missing('loadRules')),
    saveRule: fromPromise<unknown, SaveInput>(missing('saveRule')),
    deleteRule: fromPromise<unknown, { id: string }>(missing('deleteRule')),
  },
}).createMachine({
  id: 'alertRules',
  context: { rules: [], draft: null, targetId: null, firstDraft: null, failed: false },
  initial: 'idle',
  on: {
    // Al desactivar los avisos: el servidor ya borró las reglas.
    RESET: { target: '.idle', actions: assign({ rules: [], draft: null, targetId: null, failed: false }) },
  },
  states: {
    idle: {
      on: { LOAD: { target: 'loading', actions: assign({ firstDraft: ({ event }) => event.firstDraft ?? null }) } },
    },
    loading: {
      invoke: {
        src: 'loadRules',
        onDone: [
          {
            guard: ({ context, event }) => event.output.length === 0 && context.firstDraft !== null,
            target: 'editing',
            actions: assign(({ context }) => ({
              rules: [], draft: context.firstDraft, targetId: null, firstDraft: null, failed: false,
            })),
          },
          {
            target: 'list',
            actions: assign(({ event }) => ({ rules: event.output, draft: null, targetId: null, firstDraft: null })),
          },
        ],
        onError: 'loadFailed',
      },
    },
    loadFailed: { on: { LOAD: 'loading' } },
    list: {
      on: {
        LOAD: { target: 'loading', actions: assign({ failed: false, firstDraft: ({ event }) => event.firstDraft ?? null }) },
        NEW: {
          target: 'editing',
          actions: assign(({ event }) => ({ draft: event.draft, targetId: null, failed: false })),
        },
        EDIT: {
          guard: ({ context, event }) => context.rules.some(r => r.id === event.id),
          target: 'editing',
          actions: assign(({ context, event }) => ({
            draft: draftOf(context.rules.find(r => r.id === event.id)!), targetId: event.id, failed: false,
          })),
        },
        TOGGLE: {
          guard: ({ context, event }) => context.rules.some(r => r.id === event.id),
          target: 'toggling',
          actions: assign(({ context, event }) => {
            const draft = draftOf(context.rules.find(r => r.id === event.id)!)
            return { draft: { ...draft, enabled: !draft.enabled }, targetId: event.id, failed: false }
          }),
        },
        ASK_DELETE: { target: 'confirmingDelete', actions: assign({ targetId: ({ event }) => event.id, failed: false }) },
      },
    },
    editing: {
      on: {
        CHANGE: { actions: assign({ draft: ({ context, event }) => ({ ...context.draft!, ...event.patch }) }) },
        SAVE: { target: 'saving', actions: assign({ failed: false }) },
        CANCEL: { target: 'list', actions: assign({ draft: null, targetId: null, failed: false }) },
      },
    },
    saving: {
      invoke: {
        src: 'saveRule',
        input: ({ context }) => ({ id: context.targetId, draft: normalize(context.draft!) }),
        onDone: 'loading',
        // Con el borrador intacto: un fallo de red no puede borrar lo escrito.
        onError: { target: 'editing', actions: assign({ failed: true }) },
      },
    },
    toggling: {
      invoke: {
        src: 'saveRule',
        input: ({ context }) => ({ id: context.targetId, draft: context.draft! }),
        onDone: 'loading',
        onError: { target: 'list', actions: assign({ draft: null, targetId: null, failed: true }) },
      },
    },
    confirmingDelete: {
      on: {
        CONFIRM_DELETE: 'deleting',
        CANCEL: { target: 'list', actions: assign({ targetId: null }) },
      },
    },
    deleting: {
      invoke: {
        src: 'deleteRule',
        input: ({ context }) => ({ id: context.targetId! }),
        onDone: 'loading',
        onError: { target: 'list', actions: assign({ targetId: null, failed: true }) },
      },
    },
  },
})
