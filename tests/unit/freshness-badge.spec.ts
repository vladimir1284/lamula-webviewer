import { mount } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import FreshnessBadge from '~/components/FreshnessBadge.vue'
// Fuera del runtime de Nuxt no hay auto-import de componentes: la primitiva
// se registra a mano, como ya hace vwp-chart.spec.ts con WindBarb.
import LmStatusPill from '~/components/ui/LmStatusPill.vue'

const global = { components: { LmStatusPill } }

describe('FreshnessBadge', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-07-10T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('muestra los minutos desde el último scan', () => {
    const wrapper = mount(FreshnessBadge, {
      props: { lastSeenAt: '2026-07-10T11:50:00' },
      global,
    })
    expect(wrapper.text()).toContain('hace 10 min')
    // El estado se afirma por su nombre semántico, no por la clase de color:
    // con el rediseño (D62) la pastilla pinta desde tokens y la clase concreta
    // dejó de ser parte del contrato.
    expect(wrapper.attributes('data-state')).toBe('live')
  })

  it('marca como stale pasados 30 minutos', () => {
    const wrapper = mount(FreshnessBadge, {
      props: { lastSeenAt: '2026-07-10T11:00:00' },
      global,
    })
    expect(wrapper.text()).toContain('hace 1 h')
    expect(wrapper.attributes('data-state')).toBe('late')
  })

  it('usa horas cuando pasa más de 60 minutos', () => {
    const wrapper = mount(FreshnessBadge, {
      props: { lastSeenAt: '2026-07-10T09:00:00' },
      global,
    })
    expect(wrapper.text()).toContain('hace 3 h')
  })

  it('usa días cuando pasa más de 24 horas', () => {
    const wrapper = mount(FreshnessBadge, {
      props: { lastSeenAt: '2026-07-05T12:00:00' },
      global,
    })
    expect(wrapper.text()).toContain('hace 5 d')
  })

  it('usa meses/años para timestamps muy viejos o corruptos', () => {
    const wrapper = mount(FreshnessBadge, {
      props: { lastSeenAt: '2020-01-01T00:00:00' },
      global,
    })
    expect(wrapper.text()).toMatch(/hace \d+ años/)
  })
})
