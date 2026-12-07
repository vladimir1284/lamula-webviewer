// Animación del mosaico (P4.1): mismo animationMachine y mismo pool que el
// viewer de un solo radar, con la proyección resuelta POR FRAME — el último
// slot del fixture trae la malla recalculada a propósito
// (scripts/make-mosaic-fixture.mjs), así que esta ventana cruza dos proj4.
//
// A diferencia del radar único, acá TODOS los slots tienen COG: son
// sintéticos y deterministas (scripts/make-mosaic-cogs.mjs), con el núcleo
// desplazado en cada slot. Por eso se puede verificar avance real de frames
// y no solo que la máquina no se cuelgue.
//
// COSTE DE ARRANQUE: mismos números medidos que e2e/animation.spec.ts (2
// núcleos, WebGL por SwiftShader; ver su encabezado). Los COG del mosaico
// son chicos (~11 KB) pero la malla es 1052x1034 y la decodificación por
// frame sigue costando, así que los timeouts van holgados.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { mosaicDay } from '../tests/helpers/derive'
import { formatFull } from '../utils/time-display'

// default de reloj = hora local (D28): tz fijada en playwright.config.ts
const local = (t: string) => formatFull(t, 'local', 'America/New_York')

const READY_MS = 30_000

test.describe.configure({ timeout: 90_000 })

const mosaicUrl = (slot: string, query = 'base=off') =>
  `/mosaic/${mosaicDay.domain}/${mosaicDay.product}/${isoToPath(slot)}?${query}`

/** mismo motivo que en animation.spec.ts: el click de play tiene efecto, no
 * se puede reintentar — se espera a que la hidratación termine */
async function gotoAndWaitHydrated(page: Page, url: string) {
  await page.goto(url)
  await expect(page.locator('[data-testid="mosaic-map"][data-raster-loaded="true"]'))
    .toBeVisible({ timeout: READY_MS })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(500)
}

async function maskPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.coverage-mask-canvas')
    if (!canvas || canvas.width === 0) return -1
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! > 0) painted++
    }
    return painted
  })
}

test('mosaico: play arranca en el slot que se venía viendo y avanza de frame', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  const start = mosaicDay.slotTimes[0]!
  await gotoAndWaitHydrated(page, mosaicUrl(start))

  const slider = page.getByTestId('timeline-slider')
  const startText = await slider.getAttribute('aria-valuetext')

  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', { timeout: READY_MS })

  // el frame avanza de verdad: el slider deja de marcar el slot de arranque
  await expect.poll(() => slider.getAttribute('aria-valuetext'), { timeout: READY_MS })
    .not.toBe(startText)
  expect(errors).toEqual([])
})

test('mosaico: pausar sincroniza la URL con el slot que quedó visible', async ({ page }) => {
  await gotoAndWaitHydrated(page, mosaicUrl(mosaicDay.slotTimes[0]!))
  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', { timeout: READY_MS })

  // durante el playback la URL no se toca (contrato F3)
  await expect(page).toHaveURL(new RegExp(`${isoToPath(mosaicDay.slotTimes[0]!)}`))

  await page.getByTestId('anim-play').click() // pausa
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Reproducir')

  // el slot que quedó visible (no "alguno del día"): se lee del slider y se
  // traduce a su path, que es lo que la URL tiene que llevar
  const visible = await page.getByTestId('timeline-slider').getAttribute('aria-valuetext')
  const shown = mosaicDay.slotTimes.find(t => local(t) === visible)
  expect(shown, `el slider muestra "${visible}", que no es ningún slot del día`).toBeDefined()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(shown!)}(\\?|$)`))
})

test('mosaico: la cobertura sigue al frame, no al slot de arranque', async ({ page }) => {
  // el fixture tiene un slot parcial (un solo radar aportando): su máscara
  // oscurece más superficie que la de un slot completo, así que el conteo de
  // píxeles de la máscara cambia al cruzarlo durante la reproducción
  await gotoAndWaitHydrated(page, mosaicUrl(mosaicDay.slotTimes[0]!, 'base=off&coverage=1'))
  const baseline = await maskPixels(page)
  expect(baseline).toBeGreaterThan(0)

  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', { timeout: READY_MS })

  // margen relativo, no "dos valores distintos": un par de píxeles de
  // diferencia podría venir de un re-render cualquiera, mientras que un
  // círculo de cobertura menos cambia el área oscurecida en bloque
  const seen: number[] = [baseline]
  await expect.poll(async () => {
    seen.push(await maskPixels(page))
    const max = Math.max(...seen)
    const min = Math.min(...seen)
    return (max - min) / max
  }, { timeout: READY_MS, intervals: [250] }).toBeGreaterThan(0.02)
})

test('mosaico: un pan real del usuario pausa el playback', async ({ page }) => {
  await gotoAndWaitHydrated(page, mosaicUrl(mosaicDay.slotTimes[0]!))
  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', { timeout: READY_MS })

  const map = page.getByTestId('mosaic-map')
  const box = (await map.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 120, box.y + box.height / 2, { steps: 10 })
  await page.mouse.up()

  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Reproducir', { timeout: READY_MS })
})

test('mosaico: un click previo sobre el mapa no se lleva puesto el play', async ({ page }) => {
  // mismo filtro por origen del moveend que en RadarMap (D41): el click deja
  // la marca de gesto puesta sin mover la vista, y el pool emite su moveend
  // propio al construirse
  await gotoAndWaitHydrated(page, mosaicUrl(mosaicDay.slotTimes[0]!))

  const map = page.getByTestId('mosaic-map')
  const box = (await map.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)

  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', { timeout: READY_MS })
  await page.waitForTimeout(2000)
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar')
})
