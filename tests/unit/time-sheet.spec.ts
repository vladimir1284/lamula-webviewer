// Hoja inferior del tiempo (D62): reproducción, hora, ventana y leyenda.
// La pista en sí vive en TimelineStrip y tiene su propio spec.
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimeSheet from '../../components/TimeSheet.vue'
import TimelineStrip from '../../components/TimelineStrip.vue'
import TimelineRangeBar from '../../components/TimelineRangeBar.vue'
import LmSegmented from '../../components/ui/LmSegmented.vue'
import MapLegend from '../../components/MapLegend.vue'
import LmChip from '../../components/ui/LmChip.vue'
import LmIconButton from '../../components/ui/LmIconButton.vue'
import { n0b } from '../../shared/products/defs/n0b'

const TIMES = [
  '2026-07-11T03:03:49',
  '2026-07-11T03:06:27',
  '2026-07-11T03:53:49',
]

const global = { components: { TimelineStrip, TimelineRangeBar, MapLegend, LmChip, LmIconButton, LmSegmented } }

const BASE_PROPS = {
  times: TIMES,
  current: TIMES[2],
  gaps: [],
  canPrev: true,
  canNext: true,
  playing: false,
  clock: 'utc' as const,
}

function mountSheet(props: Record<string, unknown> = {}) {
  return mount(TimeSheet, { props: { ...BASE_PROPS, ...props }, global })
}

describe('TimeSheet', () => {
  it('muestra la hora del barrido y su zona', () => {
    const w = mountSheet()
    expect(w.text()).toContain('03:53')
    expect(w.text()).toContain('UTC')
  })

  it('emite step al usar prev/next y los deshabilita según las props', async () => {
    const w = mountSheet()
    await w.get('[data-testid="timeline-prev"]').trigger('click')
    await w.get('[data-testid="timeline-next"]').trigger('click')
    expect(w.emitted('step')).toEqual([[-1], [1]])

    await w.setProps({ canPrev: false, canNext: false })
    expect(w.get('[data-testid="timeline-prev"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="timeline-next"]').attributes('disabled')).toBeDefined()
  })

  it('el botón de reproducción cambia de nombre accesible y emite toggle', async () => {
    const w = mountSheet()
    expect(w.get('[data-testid="anim-play"]').attributes('aria-label')).toBe('Reproducir')
    await w.get('[data-testid="anim-play"]').trigger('click')
    expect(w.emitted('toggle')).toHaveLength(1)

    await w.setProps({ playing: true })
    expect(w.get('[data-testid="anim-play"]').attributes('aria-label')).toBe('Pausar')
  })

  it('sin reproducción no hay botón de play ni pastilla de velocidad', () => {
    // Antes de D60 la vista de mosaico entraba por acá; el contrato sigue.
    const w = mountSheet({ showPlay: false })
    expect(w.find('[data-testid="anim-play"]').exists()).toBe(false)
    expect(w.find('[data-testid="timeline-speed"]').exists()).toBe(false)
  })

  it('la pastilla de ventana mide el rango dibujado, no el número de frames', () => {
    // 03:03:49 → 03:53:49 son 50 minutos, los mismos que muestra la maqueta.
    expect(mountSheet().get('[data-testid="timeline-menu"]').text()).toBe('50 min')
  })

  it('las dos pastillas abren el mismo menú', async () => {
    const w = mountSheet()
    await w.get('[data-testid="timeline-menu"]').trigger('click')
    await w.get('[data-testid="timeline-speed"]').trigger('click')
    expect(w.emitted('menu')).toHaveLength(2)
  })

  it('la leyenda solo aparece con paleta y con la paleta encendida', async () => {
    const w = mountSheet({ palette: n0b.palette })
    expect(w.find('[data-testid="legend-compact"]').exists()).toBe(true)

    await w.setProps({ showPalette: false })
    expect(w.find('[data-testid="legend-compact"]').exists()).toBe(false)

    await w.setProps({ showPalette: true, palette: null })
    expect(w.find('[data-testid="legend-compact"]').exists()).toBe(false)
  })

  it('la pista es un solo nodo, no uno por tamaño de pantalla', () => {
    // El timebar de escritorio pone la pista en la MISMA fila que los
    // controles (D62, ajuste posterior) y el de móvil la baja a su renglón.
    // Se consigue con `flex-wrap` + `order`, no duplicando el componente:
    // dos pistas serían dos `timeline-slider` y el modo estricto de
    // Playwright se rompe aunque una esté oculta.
    const w = mountSheet()
    expect(w.findAll('[data-testid="timeline-slider"]')).toHaveLength(1)
  })

  it('plegada deja solo el control para volver a abrirla, con la hora', async () => {
    const w = mountSheet({ collapsed: true })
    expect(w.find('[data-testid="timeline"]').exists()).toBe(false)
    const show = w.get('[data-testid="timeline-show"]')
    // La hora sigue a la vista: plegar es para ver más mapa, no para dejar de
    // saber qué barrido se está mirando.
    expect(show.text()).toContain('03:53')
    await show.trigger('click')
    expect(w.emitted('toggle-collapsed')).toHaveLength(1)
  })

  it('desplegada ofrece los dos controles de plegado (móvil y escritorio)', async () => {
    const w = mountSheet()
    expect(w.find('[data-testid="timeline-show"]').exists()).toBe(false)
    expect(w.find('[data-testid="timeline-hide"]').exists()).toBe(true)
    expect(w.find('[data-testid="timeline-hide-mobile"]').exists()).toBe(true)
  })

  it('las palabras de intensidad solo acompañan a la reflectividad', async () => {
    const w = mountSheet({ palette: n0b.palette, withWords: true })
    expect(w.text()).toContain('Moderada')

    await w.setProps({ withWords: false })
    expect(w.text()).not.toContain('Moderada')
  })

  it('la hora es el acceso al archivo (D65)', async () => {
    const w = mountSheet()
    const open = w.get('[data-testid="archive-open"]')
    expect(open.text()).toContain('03:53')
    await open.trigger('click')
    expect(w.emitted('archive')).toHaveLength(1)
  })

  it('con intervalo: franja con el tramo, salida y sin «Ahora» en la pista', async () => {
    const w = mountSheet()
    expect(w.find('[data-testid="range-bar"]').exists()).toBe(false)
    await w.setProps({ range: { from: TIMES[0]!, to: TIMES[2]! }, rangeTimes: Array.from({ length: 342 }, (_, i) => new Date(Date.parse(`${TIMES[0]}Z`) + i * 60_000).toISOString().slice(0, 19)), thinned: true, detail: false })
    expect(w.get('[data-testid="range-status"]').text()).toBe('3 de 342')
    expect(w.find('[data-testid="timeline-end"]').exists()).toBe(true)
    expect(w.text()).not.toContain('Ahora')
    await w.get('[data-testid="range-view-detail"]').trigger('click')
    expect(w.emitted('update:detail')).toEqual([[true]])
    await w.get('[data-testid="range-exit"]').trigger('click')
    expect(w.emitted('exit-range')).toHaveLength(1)
  })
})
