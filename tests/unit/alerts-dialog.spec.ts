// AlertsDialog renderiza el estado que le da `usePushSubscription` y traduce
// cada uno a un mensaje distinto. El composable se intercepta con `vi.mock`
// (por eso el componente lo importa explícitamente en vez de por auto-import):
// montar el real exigiría un navegador con service worker y PushManager.
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AlertRuleForm from '~/components/AlertRuleForm.vue'
import AlertsDialog from '~/components/AlertsDialog.vue'
import LmSegmented from '~/components/ui/LmSegmented.vue'
import type { PushStatus } from '~/composables/usePushSubscription'

const state = {
  status: ref<PushStatus>('off'),
  busy: ref(false),
  error: ref<string | null>(null),
  endpoint: ref<string | null>('https://push.example/x'),
  endpointHash: ref<string | null>('3faeaa74' + '0'.repeat(56)),
  subscribe: vi.fn(async () => true),
  unsubscribe: vi.fn(async () => true),
}

vi.mock('~/composables/usePushSubscription', () => ({
  usePushSubscription: () => state,
}))

function mountOpen(status: PushStatus, opts: { busy?: boolean, error?: string | null } = {}) {
  state.status.value = status
  state.busy.value = opts.busy ?? false
  state.error.value = opts.error ?? null
  const wrapper = mount(AlertsDialog, { global: { components: { AlertRuleForm, LmSegmented } } })
  wrapper.get('dialog').element.setAttribute('open', '')
  return wrapper
}

describe('alertsDialog', () => {
  beforeEach(() => {
    state.subscribe.mockClear()
    state.unsubscribe.mockClear()
  })

  it.each<PushStatus>(['unsupported', 'unavailable', 'blocked', 'off', 'lapsed', 'on'])(
    'cada estado tiene su propio texto: %s',
    (status) => {
      const text = mountOpen(status).get('[data-testid=alerts-status]').text()
      expect(text.length).toBeGreaterThan(0)
      // Una clave sin traducir se renderiza como la ruta literal.
      expect(text).not.toContain('alerts.ui.status')
    },
  )

  it('sin soporte o sin claves en el servidor no ofrece el botón: no hay nada que activar', () => {
    expect(mountOpen('unsupported').find('[data-testid=alerts-toggle]').exists()).toBe(false)
    expect(mountOpen('unavailable').find('[data-testid=alerts-toggle]').exists()).toBe(false)
  })

  it('bloqueado no ofrece el botón pero sí explica por qué: requestPermission ya no pregunta', () => {
    const w = mountOpen('blocked')
    expect(w.find('[data-testid=alerts-toggle]').exists()).toBe(false)
    expect(w.get('[data-testid=alerts-blocked]').text().length).toBeGreaterThan(0)
  })

  it('apagado da de alta', async () => {
    await mountOpen('off').get('[data-testid=alerts-toggle]').trigger('click')
    expect(state.subscribe).toHaveBeenCalledTimes(1)
    expect(state.unsubscribe).not.toHaveBeenCalled()
  })

  it('encendido da de baja, tras avisar de que se borran las reglas', async () => {
    const w = mountOpen('on')
    await w.get('[data-testid=alerts-toggle]').trigger('click')
    expect(state.unsubscribe).not.toHaveBeenCalled()
    await w.get('[data-testid=alerts-off]').trigger('click')
    expect(state.unsubscribe).toHaveBeenCalledTimes(1)
    expect(state.subscribe).not.toHaveBeenCalled()
  })

  it('caducado reintenta el alta y avisa de que se perdió sola (trampa de A0)', async () => {
    const w = mountOpen('lapsed')
    expect(w.get('[data-testid=alerts-lapsed]').text().length).toBeGreaterThan(0)
    await w.get('[data-testid=alerts-toggle]').trigger('click')
    expect(state.subscribe).toHaveBeenCalledTimes(1)
  })

  it('ocupado deshabilita el botón: dos altas a la vez crean dos suscripciones', () => {
    const btn = mountOpen('off', { busy: true }).get('[data-testid=alerts-toggle]')
    expect((btn.element as HTMLButtonElement).disabled).toBe(true)
  })

  it('el código del dispositivo solo sale con los avisos activos', () => {
    expect(mountOpen('on').get('[data-testid=alerts-device-code]').text()).toBe('3faeaa74')
    expect(mountOpen('off').find('[data-testid=alerts-device-code]').exists()).toBe(false)
  })

  it('un error se muestra', () => {
    expect(mountOpen('off', { error: 'boom' }).find('[data-testid=alerts-error]').exists()).toBe(true)
    expect(mountOpen('off').find('[data-testid=alerts-error]').exists()).toBe(false)
  })
})
