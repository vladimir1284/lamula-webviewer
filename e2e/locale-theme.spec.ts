// Idioma y tema: lo que el usuario elige no puede perderse al navegar, y el
// mapa no puede contradecir al control del tema. En móvil y en escritorio.
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { series } from '../tests/helpers/derive'
import { isoToPath } from '../shared/url/time-path'

const RADAR = `/${series.site}/${series.product}`
const AT = `${RADAR}/${isoToPath(series.times.at(-1)!)}`

const SIZES = [
  { name: 'escritorio', viewport: { width: 1280, height: 800 }, more: 'toolbar-more', suffix: '' },
  { name: 'móvil', viewport: { width: 360, height: 740 }, more: 'more-menu-toggle', suffix: '-mobile' },
]

async function goto(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

const lang = (page: Page) => page.evaluate(() => document.documentElement.lang)
const themeColors = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('meta[name="theme-color"]')].map(m => m.getAttribute('content')))

for (const { name, viewport, more, suffix } of SIZES) {
  test.describe(name, () => {
    test.use({ viewport })

    test('el menú «Más» cambia el idioma y conserva volumen y capas', async ({ page }) => {
      await goto(page, `${AT}?base=off&layers=cells`)
      await page.getByTestId(more).click()
      await expect(page.getByTestId(`locale-switch${suffix}`)).toHaveText('English')
      await page.getByTestId(`locale-switch${suffix}`).click()
      await expect(page).toHaveURL(new RegExp(`/en${AT}\\?.*layers=cells`))
      await expect.poll(() => lang(page)).toBe('en-US')
    })

    test('cambiar de observación conserva el inglés', async ({ page }) => {
      await goto(page, `/en${AT}?base=off`)
      await page.getByTestId('timeline-prev').click()
      await expect(page).not.toHaveURL(new RegExp(AT))
      await expect(page).toHaveURL(new RegExp(`/en${RADAR}/`))
      expect(await lang(page)).toBe('en-US')
    })

    test('el tema arrastra al mapa y a la barra del navegador, y vuelve', async ({ page }) => {
      await page.addInitScript(() => {
        if (!localStorage.getItem('lamula:theme')) localStorage.setItem('lamula:theme', 'dark')
      })
      await goto(page, AT)
      await expect(page).toHaveURL(/base=carto-dark/)
      expect(await themeColors(page)).toEqual(['#161C2B', '#161C2B'])

      await page.getByTestId(more).click()
      await page.getByTestId(`prefs-open${suffix}`).click()
      await page.getByTestId('pref-theme-light').click()
      await expect(page).not.toHaveURL(/base=/)
      expect(await themeColors(page)).toEqual(['#FFFFFF', '#FFFFFF'])
      await expect(page.getByTestId('pref-theme-light')).toHaveAttribute('aria-checked', 'true')

      // Reabrir sin query: el oscuro de antes no quedó guardado como elección.
      await goto(page, AT)
      expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(false)
      await expect(page).not.toHaveURL(/base=/)
    })
  })
}

test('abrir en inglés sin instante no pierde el idioma al resolver el último volumen', async ({ page }) => {
  await goto(page, `/en${RADAR}?base=off`)
  await expect(page).toHaveURL(new RegExp(`/en${RADAR}/\\d{8}T\\d{6}`))
})

test('el inglés sobrevive a ir al mosaico, moverse y volver', async ({ page }) => {
  await goto(page, `/en${AT}?base=off`)
  await page.getByTestId('mosaic-enter-link').click()
  await expect(page).toHaveURL(/\/en\/mosaic\/[A-Z]+\/\d+\/\d{8}T\d{6}/)
  await page.waitForLoadState('networkidle')
  const before = page.url()
  await page.keyboard.press('ArrowLeft')
  await expect(page).not.toHaveURL(before)
  await expect(page).toHaveURL(/\/en\/mosaic\//)
  await page.getByTestId('mosaic-exit-link').click()
  await expect(page).toHaveURL(new RegExp('/en/[A-Z0-9]{3}/\\d+'))
})

test('una carga limpia no deja desajustes de hidratación', async ({ page }) => {
  const problems: string[] = []
  page.on('console', (m) => { if (/hydration/i.test(m.text())) problems.push(m.text()) })
  await goto(page, `${AT}?base=off`)
  expect(problems).toEqual([])
})

test('la leyenda y su título salen en el idioma de la interfaz', async ({ page }) => {
  await goto(page, `/en${AT}?base=off`)
  await expect(page.getByTestId('legend-card')).toContainText('Base reflectivity')
})

test.describe('navegador en inglés', () => {
  test.use({ locale: 'en-US' })
  test('/ abre el visor en inglés y ahí se queda', async ({ page }) => {
    await goto(page, '/')
    await expect(page).toHaveURL(/\/en\/[A-Z0-9]{3}\/\d+\/\d{8}T\d{6}/)
  })
})
