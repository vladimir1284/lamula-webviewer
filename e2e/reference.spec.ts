// Overlays de referencia (#21 anillos/radiales/retícula, #22 costa/fronteras/
// ríos) end-to-end en modo fixture. Son capas vectoriales de OL (canvas 2D en
// `.ol-layers`), así que el readback cuenta píxeles pintados en los canvas 2D
// con `base=off` (el raster WebGL no es legible por 2D y no cuenta). Se asserta
// diferencia contra la misma vista sin la capa: no depende de un valor mágico.
//
// Hidratación: el toggle tiene efecto real — un solo click tras 'networkidle'.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { rasters } from '../tests/helpers/derive'

const r = rasters[0]!
const viewerUrl = (query: string) =>
  `/${r.site_id}/${r.product_code}/${isoToPath(r.vol_time)}?${query}`

async function gotoHydrated(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

/** píxeles con alpha > 0 sumados en todos los canvas 2D de las capas de OL */
async function painted(page: Page): Promise<number> {
  return page.evaluate(() => {
    let total = 0
    for (const c of document.querySelectorAll<HTMLCanvasElement>('.ol-layers canvas')) {
      if (c.width === 0 || c.height === 0) continue
      const ctx = c.getContext('2d') // null en el canvas WebGL del raster
      if (!ctx) continue
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) total++
    }
    return total
  })
}

/** espera a que el conteo se estabilice (dos lecturas iguales) */
async function settled(page: Page): Promise<number> {
  let prev = -1
  let cur = await painted(page)
  for (let i = 0; i < 20 && cur !== prev; i++) {
    prev = cur
    await page.waitForTimeout(300)
    cur = await painted(page)
  }
  return cur
}

test.describe('referencia: URL manda', () => {
  for (const layer of ['rings', 'radials', 'grid'] as const) {
    test(`?layers=${layer} pinta sobre la vista base`, async ({ page }) => {
      await gotoHydrated(page, viewerUrl('base=off'))
      const base = await settled(page)
      await gotoHydrated(page, viewerUrl(`base=off&layers=${layer}`))
      await expect.poll(() => settled(page), { timeout: 10_000 }).toBeGreaterThan(base + 100)
    })
  }

  for (const layer of ['coast', 'borders', 'rivers'] as const) {
    test(`?layers=${layer} descarga el GeoJSON`, async ({ page }) => {
      await gotoHydrated(page, viewerUrl('base=off'))
      const base = await settled(page)
      const geo = page.waitForResponse(res => res.url().endsWith(`/geo/${layer}.json`) && res.ok())
      await gotoHydrated(page, viewerUrl(`base=off&layers=${layer}`))
      await geo
      // costa: el site del fixture está en la costa del Golfo y debe pintar.
      // Fronteras/ríos: a zoom inicial pueden quedar fuera de la vista, así que
      // solo se exige descarga OK y que no pinten MENOS que la base.
      const after = await settled(page)
      if (layer === 'coast') expect(after).toBeGreaterThan(base + 50)
      else expect(after).toBeGreaterThanOrEqual(base)
    })
  }
})

test('capas geo no se piden con la capa apagada (carga perezosa)', async ({ page }) => {
  const hits: string[] = []
  page.on('request', (q) => { if (q.url().includes('/geo/')) hits.push(q.url()) })
  await gotoHydrated(page, viewerUrl('base=off'))
  expect(hits).toEqual([])
})

test('toggle anillos: activa → ?layers=rings y pinta; desactiva → URL limpia', async ({ page }) => {
  await gotoHydrated(page, viewerUrl('base=off'))
  const base = await settled(page)

  await page.locator('[data-testid=layers-menu-toggle]').click()
  await page.locator('[data-testid=layer-toggle-rings]').click()
  await expect(page).toHaveURL(/layers=rings/)
  await expect(page).toHaveURL(new RegExp(isoToPath(r.vol_time))) // path intacto
  await expect.poll(() => settled(page), { timeout: 10_000 }).toBeGreaterThan(base + 100)

  await page.locator('[data-testid=layer-toggle-rings]').click()
  await expect(page).not.toHaveURL(/layers=/)
  await expect.poll(() => settled(page), { timeout: 10_000 }).toBe(base)
})

test('espaciado de anillos: cambia el dibujo y persiste en lamula:reference', async ({ page }) => {
  await gotoHydrated(page, viewerUrl('base=off&layers=rings'))
  await page.locator('[data-testid=layers-menu-toggle]').click()
  const select = page.locator('[data-testid=reference-step-rings]')
  await expect(select).toBeVisible()
  const before = await settled(page)

  const options = await select.locator('option').evaluateAll(os => os.map(o => (o as HTMLOptionElement).value))
  const current = await select.inputValue()
  const other = options.find(v => v !== current)!
  await select.selectOption(other) // idempotente: reintentar es seguro
  await expect.poll(() => settled(page), { timeout: 10_000 }).not.toBe(before)

  const stored = await page.evaluate(() => localStorage.getItem('lamula:reference'))
  expect(JSON.parse(stored!).ringStep).toBe(Number(other))
  expect(await page.evaluate(() => location.search)).not.toContain('ringStep') // prefs fuera de la URL
})
