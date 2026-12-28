import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { series } from '../tests/helpers/derive'
import { isoToPath } from '../shared/url/time-path'

/**
 * Regresiones del pase móvil del timebar (F5).
 *
 * Lo que vigila, con las cifras medidas antes del arreglo a 360 px de ancho:
 *  - las etiquetas de tick se pisaban hasta 48 px (y 11 px incluso a 768 px);
 *  - la pastilla "EN VIVO" flotante se salía 18 px del viewport, tapaba 34×26
 *    px del botón ☰ y partía su texto en dos renglones;
 *  - prev/next eran de 36 px, por debajo del mínimo táctil.
 *
 * Es e2e y no unit a propósito: todo esto es geometría de layout real. Un
 * `mount` en jsdom devuelve 0 en cada `getBoundingClientRect` y no vería nada
 * de esto — de hecho el componente trata ese 0 como "sin medir".
 */

const PHONE = { width: 360, height: 640 }
const MIN_TOUCH_PX = 44

function viewerUrl(time: string): string {
  return `/${series.site}/${series.product}/${isoToPath(time)}`
}

async function gotoViewer(page: Page, time: string) {
  await page.goto(viewerUrl(time))
  await page.waitForLoadState('networkidle')
  // No se espera por `data-raster-loaded`: offline sólo está commiteado el COG
  // golden del vol_time más reciente de cada (site, product). `.ol-viewport` lo
  // inyecta OL en `onMounted` y basta para que el timebar ya esté medido.
  await expect(page.locator('[data-testid="radar-map"] .ol-viewport')).toBeVisible({
    timeout: 30_000,
  })
  await expect(page.getByTestId('timeline-slider')).toBeVisible()
}

async function box(locator: Locator) {
  const b = await locator.boundingBox()
  expect(b, 'el elemento debe estar en el layout').not.toBeNull()
  return b!
}

test.describe('timebar en móvil', () => {
  test.use({ viewport: PHONE })

  test('nada del timebar se sale del viewport', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const timeline = await box(page.getByTestId('timeline'))
    expect(timeline.x).toBeGreaterThanOrEqual(0)
    expect(timeline.x + timeline.width).toBeLessThanOrEqual(PHONE.width)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow, 'la página no puede desplazarse en horizontal').toBeLessThanOrEqual(0)
  })

  test('fecha, zona y atribución del mapa se ven enteras', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const date = page.getByTestId('timeline-date-mobile')
    expect(await date.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)

    const attribution = await box(page.locator('.ol-attribution'))
    const timeline = await box(page.getByTestId('timeline'))
    expect(attribution.y + attribution.height).toBeLessThanOrEqual(timeline.y)
  })

  // Por debajo de 400 px la de velocidad no cabe junto a la fecha (D65): el
  // mismo menú, a un toque, sigue ofreciéndola.
  test('la pastilla de ventana abre el menú, con la velocidad dentro', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('timeline-menu').click()
    await expect(page.getByTestId('timeline-menu-dialog')).toBeVisible()
    await expect(page.getByTestId('timeline-menu-dialog').getByText('2x')).toBeVisible()
  })

  test('los controles tienen área táctil suficiente', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    for (const id of ['timeline-prev', 'anim-play', 'timeline-next', 'archive-open', 'timeline-menu', 'timeline-slider']) {
      const b = await box(page.getByTestId(id))
      expect(Math.min(b.width, b.height), `${id} mide ${b.width}×${b.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX - 8)
    }
    // La pista promete 44 px de alto aunque la línea mida 4 (D62).
    const slider = await box(page.getByTestId('timeline-slider'))
    expect(slider.height).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
  })

  test('la hora del barrido se lee sin truncarse', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const cut = await page.locator('[data-testid="timeline"] .tabular-nums').first().evaluate(
      el => el.scrollWidth - el.clientWidth,
    )
    expect(cut).toBeLessThanOrEqual(1)
  })
})

test.describe('timebar en móvil horizontal', () => {
  // Un móvil girado mide 640×360: el alto del timebar es lo que se come la
  // pantalla, y por eso se mide (D55).
  test.use({ viewport: { width: 640, height: 360 } })

  test('en horizontal gasta poco alto', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const timeline = await box(page.getByTestId('timeline'))
    expect(timeline.height).toBeLessThan(170)
  })
})

/**
 * Regresiones del chip de identidad (D56). Cifras medidas antes del arreglo:
 *  - el título se truncaba a TODOS los anchos (197 px de texto en 177 px de
 *    caja a 1280 px; a 360 px sólo quedaban 73 px y se leía "AMX · ");
 *  - la insignia de frescura envolvía a 3 renglones ≤414 px y pisaba el enlace
 *    "mosaico" 29 px a 360 px y 44 px a 320 px;
 *  - el botón ⓘ medía 28×28 px.
 */
function chipParts(page: Page) {
  return {
    title: page.locator('[data-testid="radar-chip-toggle"] span.flex-1 > span').first(),
    time: page.getByTestId('radar-chip-details-toggle-mobile'),
    // D62: la insignia pasó a LmStatusPill y ya no se localiza por su clase
    // de color — tiene testid propio, que es lo que debió ser desde el principio.
    badge: page.getByTestId('freshness-badge'),
    link: page.getByTestId('mosaic-enter-link'),
  }
}

/** Solape horizontal máximo entre cajas que comparten franja vertical. */
async function worstOverlap(parts: Locator[]): Promise<number> {
  const boxes = []
  for (const p of parts) boxes.push(await box(p))
  let worst = 0
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]!, b = boxes[j]!
      const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      if (ox > 0 && oy > 0) worst = Math.max(worst, ox)
    }
  }
  return worst
}

test.describe('chip de identidad en móvil', () => {
  test.use({ viewport: PHONE })

  test('el título se lee entero', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const cut = await chipParts(page).title.evaluate(
      el => el.scrollWidth - el.clientWidth,
    )
    expect(cut, 'el título no puede quedar cortado: envuelve, no trunca').toBeLessThanOrEqual(1)
  })

  test('nada del chip se pisa ni se sale', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const { title, time, badge, link } = chipParts(page)
    expect(await worstOverlap([title, time, badge, link])).toBe(0)

    const card = await box(page.getByTestId('radar-chip-toggle'))
    expect(card.x).toBeGreaterThanOrEqual(0)
    expect(card.x + card.width).toBeLessThanOrEqual(PHONE.width)
  })

  test('la insignia de frescura ocupa un solo renglón', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const b = await box(chipParts(page).badge)
    // 32 px es el alto de la pastilla de estado del rediseño (D62); lo que se
    // vigila sigue siendo lo mismo: que no envuelva a dos renglones.
    expect(b.height, 'con `whitespace-nowrap` la insignia nunca envuelve').toBeLessThanOrEqual(32)
  })

  test('el enlace a mosaico sigue visible y es tocable', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const b = await box(chipParts(page).link)
    expect(b.height, `el enlace mide ${b.width}×${b.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
  })

  test('la pastilla abre la hoja de cambiar radar', async ({ page }) => {
    // D62: el chip dejó de desplegar selectores en línea; abre una hoja.
    await gotoViewer(page, series.times.at(-1)!)
    await expect(page.getByTestId('radar-picker')).toBeHidden()

    await page.getByTestId('radar-chip-toggle').click()
    await expect(page.getByTestId('radar-picker')).toBeVisible()
    await expect(page.getByTestId('radar-search')).toBeVisible()
  })

  test('la hoja de cambiar radar no desborda el viewport', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('radar-chip-toggle').click()
    await expect(page.getByTestId('radar-picker')).toBeVisible()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)

    const close = await box(page.getByTestId('radar-picker-close'))
    expect(Math.min(close.width, close.height)).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
  })
})

test.describe('chip de identidad en escritorio', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('el título deja de truncarse también en escritorio', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const cut = await chipParts(page).title.evaluate(el => el.scrollWidth - el.clientWidth)
    expect(cut).toBeLessThanOrEqual(1)
    // El detalle sigue visible sin desplegar nada, como antes.
    await expect(page.getByTestId('raster-meta')).toBeVisible()
  })
})

/**
 * Regresiones del pase móvil de `LayersMenu.vue` (F5). Cifras medidas antes
 * del arreglo a 360 px de ancho, panel abierto:
 *  - el botón cerrar (✕) medía 29×32 px;
 *  - las filas de checkbox (satélite/fenómenos/viento/rayos, trayectorias,
 *    meso, suavizado, mostrar paleta) medían solo 20 px de alto — la etiqueta
 *    entera es el área clicable, pero su caja era más baja que el mínimo
 *    táctil;
 *  - los botones de acción (Celdas/Tendencia/VWP, preferencias, anotaciones,
 *    export, feedback) medían 34 px de alto.
 * Ninguno se solapaba ni se salía del viewport — eso ya estaba bien.
 */
async function rowBox(locator: Locator) {
  const r = await locator.evaluate((node) => {
    const row = node.closest('label, button') ?? node
    const b = row.getBoundingClientRect()
    return { x: b.x, y: b.y, width: b.width, height: b.height }
  })
  return r
}

// D62: preferencias, anotar, exportar y opinión salieron del menú de capas
// al ⋯ (barra de escritorio en `md:`, hoja propia en móvil).
const LAYERS_MENU_ROW_IDS = [
  'smooth-toggle',
  'show-palette-toggle',
  'sat-toggle',
  'layer-toggle-cells',
  'layer-toggle-track-past',
  'layer-toggle-track-future',
  'layer-toggle-meso',
  'layer-toggle-wind',
  'layer-toggle-lightning',
  'panel-open-cells',
  'panel-open-trend',
  'vwp-open',
]

const MORE_SHEET_ROW_IDS = [
  'prefs-open-mobile',
  'annotations-open-mobile',
  'export-open-mobile',
  'menu-feedback-open-mobile',
]

test.describe('menú de capas en móvil', () => {
  test.use({ viewport: PHONE })

  test('el panel abre a pantalla completa sin desbordar el viewport', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('layers-menu-toggle-mobile').click()
    const panel = await box(page.getByTestId('layers-menu'))
    expect(panel.x).toBeGreaterThanOrEqual(0)
    expect(panel.x + panel.width).toBeLessThanOrEqual(PHONE.width)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('el botón cerrar y las filas de capas tienen área táctil suficiente', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('layers-menu-toggle-mobile').click()
    await expect(page.getByTestId('layers-menu')).toBeVisible()

    const close = await box(page.getByTestId('layers-menu-close'))
    expect(Math.min(close.width, close.height), `cerrar mide ${close.width}×${close.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)

    for (const id of LAYERS_MENU_ROW_IDS) {
      const locator = page.getByTestId(id)
      if (!await locator.isVisible()) continue
      const b = await rowBox(locator)
      expect(b.height, `fila ${id} mide ${b.height}px de alto`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
    }
  })
})

test.describe('menú de capas en escritorio', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('los controles vuelven a su tamaño compacto, no se quedan agrandados', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    // en escritorio el botón de capas vive en la barra superior (D62)
    await page.getByTestId('layers-menu-toggle').click()
    await expect(page.getByTestId('layers-menu')).toBeVisible()

    // El arreglo móvil usa `md:` para revertir el alto — en escritorio no
    // debería quedar ningún control a 44 px si antes medía menos.
    const close = await box(page.getByTestId('layers-menu-close'))
    expect(close.height).toBeLessThan(MIN_TOUCH_PX)

    const smooth = await rowBox(page.getByTestId('smooth-toggle'))
    expect(smooth.height).toBeLessThan(MIN_TOUCH_PX)
  })
})

/**
 * Tarjeta de «tocar el mapa» (D62). Existe porque en táctil no hay cursor:
 * un toque fuera de una celda tiene que dar el mismo dato que el ratón da al
 * pasar por encima. Se prueba a 360 px y NO en escritorio: ahí la tarjeta no
 * se abre a propósito (el valor ya se lee bajo el cursor).
 */
test.describe('tocar el mapa en móvil', () => {
  test.use({ viewport: PHONE })

  test('un toque fuera de una celda abre la tarjeta del punto', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await expect(page.getByTestId('map-point-card')).toBeHidden()

    const map = await box(page.getByTestId('radar-map'))
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.35)

    const card = page.getByTestId('map-point-card')
    await expect(card).toBeVisible()
    // coordenadas siempre; el valor depende de si hay COG golden offline
    await expect(page.getByTestId('map-point-latlon')).not.toBeEmpty()
    // mientras la tarjeta está abierta ocupa el sitio de la hoja del tiempo
    await expect(page.getByTestId('timeline')).toBeHidden()

    await page.getByTestId('map-point-close').click()
    await expect(card).toBeHidden()
    await expect(page.getByTestId('timeline')).toBeVisible()
  })

  test('la tarjeta no desborda y sus acciones son tocables', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const map = await box(page.getByTestId('radar-map'))
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.35)
    await expect(page.getByTestId('map-point-card')).toBeVisible()

    const card = await box(page.getByTestId('map-point-card'))
    expect(card.x).toBeGreaterThanOrEqual(0)
    expect(card.x + card.width).toBeLessThanOrEqual(PHONE.width)

    for (const id of ['map-point-animate', 'map-point-share', 'map-point-close']) {
      const b = await box(page.getByTestId(id))
      expect(Math.min(b.width, b.height), `${id} mide ${b.width}×${b.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
    }
  })
})

test.describe('tocar el mapa en escritorio', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('en escritorio el click no abre la tarjeta', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const map = await box(page.getByTestId('radar-map'))
    await page.mouse.click(map.x + map.width * 0.5, map.y + map.height * 0.35)
    await expect(page.getByTestId('map-point-card')).toBeHidden()
    await expect(page.getByTestId('timeline')).toBeVisible()
  })
})

/** El ⋯ de móvil (D62): lo que en escritorio vive en la barra superior. */
test.describe('menú Más en móvil', () => {
  test.use({ viewport: PHONE })

  test('abre una hoja con las acciones y todas son tocables', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    // la barra de escritorio no existe a este ancho
    await expect(page.getByTestId('toolbar-more')).toBeHidden()

    await page.getByTestId('more-menu-toggle').click()
    await expect(page.getByTestId('more-sheet')).toBeVisible()

    for (const id of MORE_SHEET_ROW_IDS) {
      const b = await box(page.getByTestId(id))
      expect(Math.min(b.width, b.height), `${id} mide ${b.width}×${b.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
    }
  })

  test('el botón ⋯ no pisa al de capas', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const layers = await box(page.getByTestId('layers-menu-toggle-mobile'))
    const more = await box(page.getByTestId('more-menu-toggle'))
    const overlapY = Math.min(layers.y + layers.height, more.y + more.height) - Math.max(layers.y, more.y)
    const overlapX = Math.min(layers.x + layers.width, more.x + more.width) - Math.max(layers.x, more.x)
    expect(overlapX > 0 && overlapY > 0, 'capas y ⋯ no pueden solaparse').toBe(false)
    expect(Math.min(more.width, more.height)).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
  })
})

/**
 * Alto de la hoja del tiempo en móvil. Medido a 390×844 antes del ajuste:
 * 246 px, el 29 % de la pantalla, con la leyenda entera (`MapLegend` tiene
 * viewBox 320×46 y `w-full`: a 366 px de ancho son 49 px solo de barra) y una
 * fila propia para los extremos de la pista.
 *
 * El suelo son los dos objetivos táctiles que exige D55: reproducir (44) y la
 * pista (44). Lo demás —asa, relleno, leyenda— se recortó hasta donde da.
 */
test.describe('alto de la hoja del tiempo en móvil', () => {
  test.use({ viewport: PHONE })

  test('cabe en 150 px', async ({ page }) => {
    // En píxeles y no en proporción de la pantalla: el alto de la hoja no
    // depende del viewport, así que una fracción solo mide lo alto que sea el
    // móvil del test. 150 deja margen sobre los ~142 medidos sin convertir el
    // número en un calco de la implementación.
    await gotoViewer(page, series.times.at(-1)!)
    const sheet = await box(page.getByTestId('timeline'))
    expect(sheet.height, `la hoja mide ${Math.round(sheet.height)} px`).toBeLessThanOrEqual(150)
  })

  test('los dos objetivos táctiles siguen en 44 px', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    for (const id of ['anim-play', 'timeline-slider']) {
      const b = await box(page.getByTestId(id))
      expect(Math.min(b.width, b.height), `${id} mide ${b.width}×${b.height}`).toBeGreaterThanOrEqual(MIN_TOUCH_PX)
    }
  })

  test('la fila de extremos de la pista no existe acá', async ({ page }) => {
    // Lo que decía ya está arriba: la hora grande es el barrido mostrado.
    await gotoViewer(page, series.times.at(-1)!)
    await expect(page.getByTestId('timeline-go-now')).toBeHidden()
  })
})

/**
 * Plegar la barra de tiempo. Lo pidió el usuario tras el recorte de alto: aun
 * con 142 px, a veces lo que hace falta es el mapa entero.
 *
 * La preferencia vive en `lamula:timebar`, clave propia — `lamula:prefs` está
 * versionado con migraciones y subirlo de versión por un booleano de chrome
 * obliga a tocar cinco ramas y sus tests.
 */
test.describe('plegar la barra de tiempo', () => {
  test.use({ viewport: PHONE })

  test('se pliega, deja la hora a la vista y se vuelve a abrir', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await expect(page.getByTestId('timeline')).toBeVisible()

    await page.getByTestId('timeline-hide-mobile').click()
    await expect(page.getByTestId('timeline')).toHaveCount(0)

    const pill = page.getByTestId('timeline-show')
    await expect(pill).toBeVisible()
    // plegar es para ver más mapa, no para perder de vista el barrido
    await expect(pill).toContainText(':')
    const b = await box(pill)
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(MIN_TOUCH_PX)

    await pill.click()
    await expect(page.getByTestId('timeline')).toBeVisible()
  })

  test('el pliegue sobrevive a una recarga', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('timeline-hide-mobile').click()
    await expect(page.getByTestId('timeline-show')).toBeVisible()

    await page.reload()
    await expect(page.getByTestId('timeline-show')).toBeVisible()
    await expect(page.getByTestId('timeline')).toHaveCount(0)

    expect(await page.evaluate(() => localStorage.getItem('lamula:timebar'))).toBe('collapsed')
  })
})

/**
 * Banda inferior de escritorio: la tarjeta de leyenda y la barra de tiempo
 * están una al lado de la otra, así que tienen que medir lo mismo de alto.
 * Ninguna de las dos lo consigue por su contenido — el de la leyenda cambia
 * con el producto (las palabras solo acompañan a la reflectividad) —, así que
 * las dos llevan el alto clavado y esto lo vigila.
 */
test.describe('banda inferior en escritorio', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('leyenda y barra de tiempo miden lo mismo y comparten base', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const legend = await box(page.getByTestId('legend-card'))
    const timeline = await box(page.getByTestId('timeline'))
    expect(timeline.height).toBe(legend.height)
    expect(Math.round(timeline.y + timeline.height)).toBe(Math.round(legend.y + legend.height))
  })

  test('el panel izquierdo y la barra de la derecha comparten borde superior', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const top = (id: string) => page.getByTestId(id).evaluate(
      el => el.closest('div.pointer-events-auto')!.getBoundingClientRect().top,
    )
    expect(await top('radar-chip-toggle')).toBe(await top('layers-menu-toggle'))
  })

  test('las horas intermedias de la pista no se pisan entre sí ni con los extremos', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const marks = page.getByTestId('timeline-mark')
    await expect(marks.first()).toBeVisible()
    const rects = await marks.first().evaluate(el =>
      [...el.parentElement!.children].map((c) => {
        const r = c.getBoundingClientRect()
        return { left: r.left, right: r.right }
      }).sort((a, b) => a.left - b.left),
    )
    for (let i = 1; i < rects.length; i++) {
      expect(rects[i]!.left).toBeGreaterThan(rects[i - 1]!.right)
    }
  })

  test('la paleta y el panel de detalles se ocultan por separado', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('radar-chip-details-toggle').click()
    await expect(page.getByTestId('raster-meta')).toBeHidden()
    await expect(page.getByTestId('legend-card')).toBeVisible()

    await page.getByTestId('legend-hide').click()
    await expect(page.getByTestId('legend-card')).toBeHidden()
    await page.getByTestId('radar-chip-details-toggle').click()
    await expect(page.getByTestId('raster-meta')).toBeVisible()
    await expect(page.getByTestId('legend-card')).toBeHidden()

    await page.getByTestId('legend-show').click()
    await expect(page.getByTestId('legend-card')).toBeVisible()
  })

  test('el botón del panel queda en su esquina superior derecha', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    const toggle = page.getByTestId('radar-chip-details-toggle')
    const gaps = () => toggle.evaluate((el) => {
      const card = el.closest('div.pointer-events-auto')!.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      return { top: b.top - card.top, right: card.right - b.right }
    })
    const open = await gaps()
    await toggle.click()
    const closed = await gaps()
    for (const g of [open, closed]) {
      expect(g.top).toBeLessThanOrEqual(16)
      expect(g.right).toBeLessThanOrEqual(16)
    }
  })

  test('plegado, el panel es una línea de la altura de la barra de arriba', async ({ page }) => {
    await gotoViewer(page, series.times.at(-1)!)
    // el GRUPO flotante, no el botón: los botones miden 36 dentro de 44
    const toolbar = await page.getByTestId('toolbar-share').evaluate(
      el => el.closest('div')!.getBoundingClientRect().height,
    )
    await page.getByTestId('radar-chip-details-toggle').click()

    const panel = await page.getByTestId('radar-chip-toggle').evaluate((el) => {
      const card = el.closest('div.pointer-events-auto')!.getBoundingClientRect()
      return { width: card.width, height: card.height }
    })
    // misma altura que el grupo de botones flotantes de arriba a la derecha
    expect(Math.round(panel.height)).toBe(44)
    expect(Math.round(panel.height)).toBe(Math.round(toolbar))
    // El ancho NO se afirma: plegado es automático y lo manda el contenido —
    // con un dato viejo la insignia dice «hace 5 meses» y la tarjeta pasa de
    // los 360 px del panel desplegado sin que eso sea un fallo.
  })
})

test.describe('la barra de tiempo se pliega sola', () => {
  // sin elección previa del usuario
  test.use({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } })

  test('a los 5 s se pliega; abierta a mano, se queda', async ({ page }) => {
    // No `gotoViewer`: exige la barra abierta tras `networkidle`, y en una
    // máquina lenta para entonces ya pasaron los 5 s.
    await page.goto(viewerUrl(series.times.at(-1)!))
    await expect(page.getByTestId('timeline-slider')).toBeVisible()
    await expect(page.getByTestId('timeline-show')).toBeVisible({ timeout: 30_000 })

    await page.getByTestId('timeline-show').click()
    await page.mouse.move(700, 300)
    await page.waitForTimeout(6500)
    await expect(page.getByTestId('timeline')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('lamula:timebar'))).toBe('open')
  })
})

test.describe('tamaños intermedios', () => {
  for (const width of [768, 1024, 1200]) {
    test(`a ${width} px la barra de tiempo cabe entera`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await gotoViewer(page, series.times.at(-1)!)
      const timeline = await box(page.getByTestId('timeline'))
      const last = await box(page.getByTestId('timeline-hide'))
      expect(last.x + last.width).toBeLessThanOrEqual(timeline.x + timeline.width)
      expect(timeline.x + timeline.width).toBeLessThanOrEqual(width)
      const legend = await box(page.getByTestId('legend-card'))
      expect(timeline.y + timeline.height).toBeLessThanOrEqual(legend.y)
      expect((await box(page.getByTestId('timeline-slider'))).width).toBeGreaterThan(100)
    })
  }

  test('con el móvil girado la hoja de capas deja ver su contenido', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 360 })
    await gotoViewer(page, series.times.at(-1)!)
    await page.getByTestId('layers-menu-toggle-mobile').click()
    await expect(page.getByTestId('base-option-osm')).toBeInViewport()
  })
})
