// Exportación de la vista de mosaico (D61), en modo fixture.
//
// El exportador es el mismo de F7 — `utils/export/` no sabe qué mapa está
// montado — así que acá no se re-prueba el compositor ni el chrome: lo que
// se verifica es que MosaicMap.vue cumple el contrato de `MapCaptureHandle`
// (PNG con píxeles, nombre de fichero con el domain_id, y la secuencia del
// pool de animación con la proyección por frame de D60).
//
// Tiempos: los medidos en este contenedor (decisión 41) — 2 núcleos y WebGL
// por SwiftShader.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { mosaicDay, products } from '../tests/helpers/derive'
import { gifFrameCount } from '../tests/helpers/gif'

const mnemonic = products.find(p => p.code === mosaicDay.product)!.mnemonic
const slot = mosaicDay.slotTimes[0]!

const READY_MS = 30_000

test.describe.configure({ timeout: 240_000 })

const url = (query: string) =>
  `/mosaic/${mosaicDay.domain}/${mosaicDay.product}/${isoToPath(slot)}?${query}`

async function openExportDialog(page: Page, query: string) {
  await page.goto(url(query))
  await expect(page.getByTestId('mosaic-map')).toHaveAttribute('data-raster-loaded', 'true', {
    timeout: READY_MS,
  })
  await page.waitForLoadState('networkidle')
  // clicks CON EFECTO: uno solo tras networkidle, nunca reintentos
  await page.getByTestId('layers-menu-toggle').click()
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-dialog')).toBeVisible()
  await expect(page.getByTestId('export-download')).toBeEnabled({ timeout: READY_MS })
}

/** píxeles no transparentes del canvas de previsualización */
function previewInk(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid="export-preview"]')
    if (!c) return -1
    const ctx = c.getContext('2d')
    if (!ctx) return -1
    const { data } = ctx.getImageData(0, 0, c.width, c.height)
    let n = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) n++
    return n
  })
}

test('exporta un PNG del mosaico y lo nombra con el dominio', async ({ page }) => {
  await openExportDialog(page, 'layers=cells,wind,lightning&coverage=1')

  expect(await previewInk(page)).toBeGreaterThan(1000)
  // ninguna capa omitida por tainting: las fuentes de teselas llevan
  // crossOrigin (D40) y las capas propias del mosaico son del mismo origen
  await expect(page.getByTestId('export-notice')).toHaveCount(0)
  await expect(page.getByTestId('export-error')).toHaveCount(0)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-download').click(),
  ])
  expect(download.suggestedFilename()).toBe(
    `lamula_${mosaicDay.domain}_${mnemonic}_${isoToPath(slot)}Z.png`,
  )

  const bytes = readFileSync(await download.path())
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(300)
})

test('la secuencia del mosaico exige haber reproducido la animación', async ({ page }) => {
  await page.goto(url('base=off'))
  await expect(page.getByTestId('mosaic-map')).toHaveAttribute('data-raster-loaded', 'true', {
    timeout: READY_MS,
  })
  await page.waitForLoadState('networkidle')

  await page.getByTestId('layers-menu-toggle').click()
  await page.getByTestId('export-open').click()
  // sin pool no hay frames que recorrer: solo cabe el bucle de fases
  await expect(page.getByTestId('export-anim-sequence')).toBeDisabled()
  await page.getByTestId('export-close').click()

  // play crea el pool; pausar deja los frames quietos
  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Pausar', {
    timeout: READY_MS,
  })
  await page.getByTestId('anim-play').click()
  await expect(page.getByTestId('anim-play')).toHaveAttribute('aria-label', 'Reproducir', {
    timeout: READY_MS,
  })

  // abrir el diálogo cierra el menú de capas: hay que volver a desplegarlo
  await page.getByTestId('layers-menu-toggle').click()
  await page.getByTestId('export-open').click()
  await expect(page.getByTestId('export-anim-sequence')).toBeEnabled()
  await expect(page.getByTestId('export-anim-sequence')).toHaveAttribute('aria-pressed', 'true')

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 180_000 }),
    page.getByTestId('export-anim-run').click(),
  ])
  expect(download.suggestedFilename()).toMatch(
    new RegExp(`^lamula_${mosaicDay.domain}_${mnemonic}_\\d{8}T\\d{6}Z\\.gif$`),
  )

  const bytes = readFileSync(await download.path())
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  // un frame de salida por slot de la ventana de animación: el fixture cabe
  // entero en las 12 muestras del default (PREF_DEFAULTS.animationFrames)
  expect(gifFrameCount(bytes)).toBe(mosaicDay.slotTimes.length)
})
