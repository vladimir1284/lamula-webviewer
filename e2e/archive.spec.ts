// Intervalo del archivo (D65): el selector se abre desde la barra de tiempo.
//
// Las grabaciones abarcan 13 minutos. Lo que exige días, huecos o más de 24
// observaciones usa un archivo sintético de 72 h servido con `page.route`: vale
// para el camino de cliente, pero no para el render de servidor, que no pasa
// por el navegador. Los enlaces directos se prueban con las grabaciones.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { syntheticTimes } from '../tests/helpers/archive'
import { mosaicDay, radars, series } from '../tests/helpers/derive'
import { formatHhmm } from '../utils/time-display'

const TZ = 'America/New_York'
test.use({ locale: 'es-ES' })

const base = `/${series.site}/${series.product}/`
const first = series.times[0]!
const last = series.times.at(-1)!

async function gotoHydrated(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

/** 72 h de observaciones que acaban en la última grabada. */
async function mockArchive(page: Page) {
  const times = syntheticTimes({ end: last })
  const template = (({ created_at: _c, size_bytes: _s, ...r }) => r)(series.rows.at(-1)!)
  const row = (t: string) => ({ ...template, vol_time: t, r2_key: `sim/${t}.tif`, cog_url: null })
  await page.route(/\/api\/rasters\/(times|day|closest|next|prev)\?/, (route) => {
    const url = new URL(route.request().url())
    const kind = url.pathname.split('/').at(-1)
    const day = url.searchParams.get('day')
    if (kind === 'times') return route.fulfill({ json: times.filter(t => t.startsWith(day!)) })
    if (kind === 'day') return route.fulfill({ json: times.filter(t => t.startsWith(day!)).map(row) })
    const at = url.searchParams.get('t')!
    const hit = kind === 'next'
      ? times.find(t => t > at)
      : kind === 'prev' ? times.findLast(t => t < at) : times.findLast(t => t <= at)
    return hit ? route.fulfill({ json: row(hit) }) : route.fulfill({ status: 404, json: {} })
  })
  return times
}

const shownTime = (page: Page) => new URL(page.url()).pathname.split('/').at(-1)

test('de la barra al intervalo: cruza medianoche, no pasa de 24 y nada se reproduce solo', async ({ page }) => {
  test.slow() // recorrido largo: a solas ya gasta 17-24 s de los 30
  const times = await mockArchive(page)
  await gotoHydrated(page, base + isoToPath(last))

  // única puerta: la barra. En Capas ya no hay fechas.
  await page.getByTestId('archive-open').click()
  // misma hora local en el selector y en la barra
  await expect(page.getByTestId('archive-coverage')).toContainText(formatHhmm(last, 'local', TZ))
  await expect(page.getByTestId('archive-open')).toContainText(formatHhmm(last, 'local', TZ))
  await expect(page.getByTestId('archive-apply')).toBeDisabled()

  await page.getByTestId('archive-hour-2026-07-09-22').click()
  await page.getByTestId('archive-hour-2026-07-10-14').click()
  await page.getByTestId('archive-apply').click()

  await expect(page).toHaveURL(/from=\d{8}T\d{6}&to=\d{8}T\d{6}$/)
  const q = new URL(page.url()).searchParams
  const inside = times.map(isoToPath).filter(t => t >= q.get('from')! && t <= q.get('to')!)
  expect(inside.length).toBeGreaterThan(300)
  await expect(page.getByTestId('range-status')).toHaveText(`24 de ${inside.length}`)
  await expect(page.getByTestId('timeline-tick')).toHaveCount(24)
  expect(shownTime(page)).toBe(inside[0])

  // exploración manual: tras un rato sigue en la misma observación
  await page.waitForTimeout(2500)
  expect(shownTime(page)).toBe(inside[0])
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Reproducir')

  // Resumen salta entre las 24; Detalle va de una en una
  await expect(page.getByTestId('timeline-prev')).toBeDisabled()
  await page.getByTestId('timeline-next').click()
  await expect.poll(() => inside.indexOf(shownTime(page)!)).toBeGreaterThan(5)
  const at = inside.indexOf(shownTime(page)!)
  await page.getByTestId('range-view-detail').click()
  await expect(page).toHaveURL(/detail=1/)
  expect(shownTime(page)).toBe(inside[at])
  await expect(page.getByTestId('timeline-tick')).toHaveCount(24)
  await page.getByTestId('timeline-next').click()
  await expect.poll(() => shownTime(page)).toBe(inside[at + 1])
  await page.getByTestId('range-view-overview').click()
  await expect(page).not.toHaveURL(/detail=1/)
  expect(shownTime(page)).toBe(inside[at + 1])

  // el navegador: tocar a la mitad entra en Detalle allí; arrastrar lo lleva al final
  const nav = page.getByTestId('range-nav')
  const box = (await nav.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page).toHaveURL(/detail=1/)
  const middle = inside.indexOf(shownTime(page)!)
  expect(Math.abs(middle - inside.length / 2)).toBeLessThan(inside.length * 0.1)
  const frame = (await page.getByTestId('range-nav-frame').boundingBox())!
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width, frame.y, { steps: 5 })
  await expect(page.getByTestId('range-nav-bubble')).toBeVisible()
  expect(inside.indexOf(shownTime(page)!)).toBe(middle)
  await page.mouse.up()
  await expect.poll(() => inside.indexOf(shownTime(page)!)).toBeGreaterThanOrEqual(inside.length - 24)
  await expect(page.getByTestId('timeline-tick')).toHaveCount(24)
  await expect(page.getByTestId('timeline-next')).toBeEnabled()

  // nada en pantalla dice «En vivo» con un intervalo abierto
  await expect(page.getByTestId('freshness-badge')).toHaveText('Archivo')
  await expect(page.getByText('En vivo', { exact: true })).toHaveCount(0)

  // un solo paso atrás deshace el intervalo entero
  await page.goBack()
  await expect(page.getByTestId('range-bar')).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`${isoToPath(last)}$`))
})

test('salir del intervalo vuelve a la última observación', async ({ page }) => {
  await gotoHydrated(page, `${base}${isoToPath(first)}?from=${isoToPath(first)}&to=${isoToPath(series.times[2]!)}`)
  await page.getByTestId('range-exit').click()
  await expect(page.getByTestId('range-bar')).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`${isoToPath(last)}$`))
})

// Vigila los dos lados de «sin reproducción automática»: el play explícito
// funciona, y cambiar qué se mira lo detiene. El último volumen es el único con
// COG en las grabaciones; tiempos de arranque, en animation.spec.ts.
test('el play explícito reproduce el intervalo y salir de él lo detiene', async ({ page }) => {
  test.setTimeout(90_000)
  const range = `from=${isoToPath(first)}&to=${isoToPath(last)}`
  await gotoHydrated(page, `${base}${isoToPath(last)}?${range}`)
  await expect(page.locator('[data-testid="radar-map"][data-raster-loaded="true"]')).toBeVisible({ timeout: 30_000 })
  const play = page.getByTestId('anim-play')
  await play.click()
  await expect(play).toHaveAttribute('aria-label', 'Pausar', { timeout: 30_000 })
  await page.getByTestId('range-exit').click()
  await expect(play).toHaveAttribute('aria-label', 'Reproducir')
  await expect(page.getByTestId('range-bar')).toHaveCount(0)
})

test('un enlace con intervalo llega resuelto del servidor y sobrevive a recargar', async ({ page }) => {
  const errors: string[] = []
  page.on('console', m => /hydrat/i.test(m.text()) && errors.push(m.text()))
  const [from, , to] = series.times.map(isoToPath)
  const url = `${base}${from}?from=${from}&to=${to}`
  const html = await (await page.request.get(url)).text()
  expect(html).toContain('data-testid="range-bar"')

  await gotoHydrated(page, url)
  await expect(page.getByTestId('range-status')).toHaveText('3 observaciones')
  await expect(page.getByTestId('range-view-detail')).toHaveCount(0)
  await expect(page.getByTestId('timeline-prev')).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(new RegExp(`${to}\\?`))
  // el extremo es el del intervalo, aunque el archivo siga
  await expect(page.getByTestId('timeline-next')).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await page.reload()
  await page.waitForLoadState('networkidle')
  expect(shownTime(page)).toBe(to)
  await expect(page.getByTestId('range-status')).toHaveText('3 observaciones')
  expect(errors).toEqual([])
})

test('teclado: flechas en la rejilla sin mover el mapa, Escape devuelve el foco', async ({ page }) => {
  await mockArchive(page)
  await gotoHydrated(page, base + isoToPath(last))
  const before = page.url()
  await page.getByTestId('archive-open').focus()
  await page.keyboard.press('Enter')
  const cell = page.locator('[data-hour][tabindex="0"]')
  await expect(cell).toHaveCount(1)
  await cell.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('archive-apply')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('archive-dialog')).toBeHidden()
  await expect(page.getByTestId('archive-open')).toBeFocused()
  expect(page.url()).toBe(before)
})

test('radar sin observaciones: se dice, no se ofrece una rejilla vacía', async ({ page }) => {
  await page.route(/\/api\/rasters\/times\?/, r => r.fulfill({ json: [] }))
  await gotoHydrated(page, `/${radars[0]!.site_id}/${series.product}/${isoToPath(last)}`)
  await page.getByTestId('archive-open').first().click()
  await expect(page.getByTestId('archive-empty')).toBeVisible()
})

test('mosaico: mismo selector, misma franja', async ({ page }) => {
  const slots = mosaicDay.slotTimes
  await gotoHydrated(page, `/mosaic/${mosaicDay.domain}/${mosaicDay.product}/${isoToPath(slots.at(-1)!)}`)
  await page.getByTestId('archive-open').click()
  await page.getByTestId('archive-preset-all').click()
  await page.getByTestId('archive-apply').click()
  await expect(page.getByTestId('range-status')).toHaveText(`${slots.length} observaciones`)
  await expect(page).toHaveURL(new RegExp(`${isoToPath(slots[0]!)}\\?.*from=${isoToPath(slots[0]!)}`))
  await page.getByTestId('timeline-next').click()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(slots[1]!)}\\?`))
  await page.getByTestId('range-exit').click()
  await expect(page.getByTestId('range-bar')).toHaveCount(0)
})

test.describe('móvil', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true })
  test('pantalla completa, celdas tocables y la acción siempre a la vista', async ({ page }) => {
    await mockArchive(page)
    await gotoHydrated(page, base + isoToPath(last))
    await page.getByTestId('archive-open').tap()
    const box = (await page.getByTestId('archive-dialog').boundingBox())!
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 360, 640])
    await page.getByTestId('archive-day-2026-07-09').tap()
    const cell = page.getByTestId('archive-hour-2026-07-09-22')
    const c = (await cell.boundingBox())!
    expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44)
    await cell.tap()
    await page.getByTestId('archive-day-2026-07-10').tap()
    await page.getByTestId('archive-hour-2026-07-10-14').tap()
    const apply = (await page.getByTestId('archive-apply').boundingBox())!
    expect(apply.y + apply.height).toBeLessThanOrEqual(640)
    await page.getByTestId('archive-apply').tap()
    await expect(page.getByTestId('range-bar')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  })
})

// Móvil girado: el panel izquierdo abierto tapaba la hora, que es la única
// puerta al archivo. Tablet: la franja con navegador no se sale.
for (const [width, height] of [[844, 390], [768, 1024], [1280, 720]] as const) {
  test(`${width}×${height}: se llega al intervalo y la franja cabe`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await mockArchive(page)
    await gotoHydrated(page, base + isoToPath(last))
    await page.getByTestId('archive-open').click()
    await page.getByTestId('archive-preset-all').click()
    await page.getByTestId('archive-apply').click()
    const box = (await page.getByTestId('range-bar').boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    // en escritorio flota sobre la barra de tiempo y no la sobrepasa
    const sheet = (await page.getByTestId('timeline').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(sheet.x - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(sheet.x + sheet.width + 1)
    const range = (await page.getByTestId('range-label').boundingBox())!
    const status = (await page.getByTestId('range-status').boundingBox())!
    expect(status.y).toBeGreaterThan(range.y + range.height / 3)
    const exit = (await page.getByTestId('range-exit').boundingBox())!
    expect(exit.x + exit.width).toBeLessThanOrEqual(box.x + box.width)
    const zoom = (await page.getByTestId('zoom-in').boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(zoom.x)
    const nav = (await page.getByTestId('range-nav').boundingBox())!
    expect(nav.width).toBeGreaterThanOrEqual(120)
    await page.getByTestId('range-exit').click()
    await expect(page.getByTestId('range-bar')).toHaveCount(0)
  })
}
