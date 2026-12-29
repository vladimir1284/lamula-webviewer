import { mount } from '@vue/test-utils'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import RadarPickerSheet from '~/components/RadarPickerSheet.vue'
import LmIconButton from '~/components/ui/LmIconButton.vue'
import LmSheet from '~/components/ui/LmSheet.vue'
import LmToggleChip from '~/components/ui/LmToggleChip.vue'

// Auto-imports de Nuxt que esta hoja usa y que en vitest no existen.
beforeAll(() => {
  vi.stubGlobal('useLocalePath', () => (path: string) => path)
  vi.stubGlobal('useProductLabel', () => (_def: unknown, fallback: string) => fallback)
})
afterAll(() => vi.unstubAllGlobals())

const radars = Array.from({ length: 14 }, (_, i) => ({
  site_id: `A${String.fromCharCode(65 + i)}X`, icao: null, last_seen_at: '2026-07-11T03:00:00',
}))

function montar(n = radars.length) {
  return mount(RadarPickerSheet, {
    props: { open: false, radars: radars.slice(0, n), site: 'AAX', rasterProducts: [], product: 153, recent: ['AAX'] } as never,
    global: { components: { LmSheet, LmIconButton, LmToggleChip }, stubs: { NuxtLink: true } },
  })
}
const alto = (w: ReturnType<typeof montar>) => parseFloat((w.get('[data-testid=radar-list]').element as HTMLElement).style.maxHeight)

describe('lista de RadarPickerSheet', () => {
  it('tres filas y la cuarta difuminada; al entrar en el buscador, diez', async () => {
    const w = montar()
    expect(alto(w) / 3.5).toBeCloseTo(3.75)
    expect(w.get('[data-testid=radar-list]').classes()).toContain('radar-list-fade')
    await w.get('[data-testid=radar-search]').trigger('focus')
    expect(alto(w) / 3.5).toBeCloseTo(10.75)
    expect(w.find('[data-testid=radar-recent-AAX]').exists()).toBe(false)
    await w.get('[data-testid=radar-search]').trigger('blur')
    expect(alto(w) / 3.5).toBeCloseTo(10.75)
  })
  it('si caben todos no hay recorte ni difuminado', () => {
    const w = montar(3)
    expect(alto(w)).toBeNaN()
    expect(w.get('[data-testid=radar-list]').classes()).not.toContain('radar-list-fade')
  })
  it('sin coincidencias lo dice', async () => {
    const w = montar()
    await w.get('[data-testid=radar-search]').setValue('zzz')
    expect(w.get('[data-testid=radar-list-empty]').text()).toContain('zzz')
  })
})
