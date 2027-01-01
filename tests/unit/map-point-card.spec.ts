// Tarjeta de «tocar el mapa» (D62): el valor, su significado en palabras y
// de dónde viene. Lo que importa es que no mienta cuando no hay dato.
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MapPointCard from '~/components/MapPointCard.vue'
import LmIconButton from '~/components/ui/LmIconButton.vue'
import { n0b } from '~/shared/products/defs/n0b'
import { du3 } from '~/shared/products/defs/du3'

const global = { components: { LmIconButton } }

const AMX = { lat: 25.61, lon: -80.41 }

function mountCard(over: Record<string, unknown> = {}) {
  return mount(MapPointCard, {
    props: {
      sample: { lat: 25.9, lon: -80.1, level: 76, value: 38, rangeFolded: false },
      productDef: n0b,
      raster: { vcp: 215, el_angle: 0.5 } as never,
      radar: AMX,
      units: 'imperial' as const,
      volTimeLabel: '09:39',
      ...over,
    } as never,
    global,
  })
}

describe('MapPointCard', () => {
  it('traduce el valor a palabras en los productos de reflectividad', () => {
    expect(mountCard().get('[data-testid=map-point-category]').text()).toBe('Moderada')
  })

  it('en un producto que no es reflectividad muestra valor y unidad, sin palabras', () => {
    const w = mountCard({ productDef: du3, sample: { lat: 25.9, lon: -80.1, level: 10, value: 1.5, rangeFolded: false } })
    const text = w.get('[data-testid=map-point-category]').text()
    expect(text).not.toBe('Moderada')
    expect(text).toContain('1.5')
  })

  it('range folded se nombra, no se inventa un valor', () => {
    const w = mountCard({ sample: { lat: 25.9, lon: -80.1, level: 1, value: null, rangeFolded: true } })
    expect(w.get('[data-testid=map-point-category]').text()).toBe('Ambigüedad en distancia')
  })

  it('sin dato lo dice', () => {
    const w = mountCard({ sample: { lat: 25.9, lon: -80.1, level: null, value: null, rangeFolded: false } })
    expect(w.get('[data-testid=map-point-category]').text()).toBe('Sin dato en este punto')
  })

  it('da la distancia y el rumbo desde el radar', () => {
    // (25.9, -80.1) queda al noreste de AMX (25.61, -80.41)
    expect(mountCard().text()).toMatch(/\d+ km al NE del radar/)
  })

  it('sin posición del radar no inventa una distancia', () => {
    expect(mountCard({ radar: null }).text()).not.toContain('km al')
  })

  it('las acciones emiten sin tocar nada más', async () => {
    const w = mountCard()
    await w.get('[data-testid=map-point-animate]').trigger('click')
    await w.get('[data-testid=map-point-share]').trigger('click')
    await w.get('[data-testid=map-point-vcp]').trigger('click')
    await w.get('[data-testid=map-point-close]').trigger('click')
    expect(w.emitted('animate')).toHaveLength(1)
    expect(w.emitted('share')).toHaveLength(1)
    expect(w.emitted('vcpInfo')).toHaveLength(1)
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('sin VCP el botón de ayuda queda deshabilitado', () => {
    const w = mountCard({ raster: { vcp: null, el_angle: 0.5 } })
    expect(w.get('[data-testid=map-point-vcp]').attributes('disabled')).toBeDefined()
  })
})
