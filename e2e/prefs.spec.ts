// Preferencias de usuario (D28): diálogo, persistencia en lamula:prefs v5,
// aplicación de units/clock/coverage/smooth/smoothRadius/showPalette y
// migración desde v1/v2/v3/v4 — end-to-end en modo fixture.
//
// Hidratación (hallazgo documentado en animation.spec.ts): abrir el diálogo
// y togglear controles son clicks con efecto real — UN solo click tras
// 'networkidle', jamás reintentos. Los asserts idempotentes (contenido de
// localStorage, texto) sí van en expect(...).toPass.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { formatFullParts } from '../utils/time-display'
import { mesoVolume, rasters, series } from '../tests/helpers/derive'

const PREFS_KEY = 'lamula:prefs'
const local = (t: string) => formatFullParts(t, 'local', 'America/New_York')

async function expectVolTime(page: Page, parts: { date: string, time: string }) {
  await expect(page.getByTestId('raster-vol-time')).toContainText(parts.time)
  await expect(page.getByTestId('raster-vol-date')).toContainText(parts.date)
}

const mesoRaster = rasters.find(
  r => r.site_id === mesoVolume.site && r.vol_time === mesoVolume.volTime,
)!

const viewerUrl = (r: { site_id: string, product_code: number, vol_time: string }, query = '') =>
  `/${r.site_id}/${r.product_code}/${isoToPath(r.vol_time)}${query ? `?${query}` : ''}`

async function gotoHydrated(page: Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

function seedPrefs(page: Page, value: Record<string, unknown>) {
  return page.addInitScript(
    ([key, json]) => localStorage.setItem(key!, json!),
    [PREFS_KEY, JSON.stringify(value)],
  )
}

const readPrefs = async (page: Page) =>
  JSON.parse(await page.evaluate(key => localStorage.getItem(key) ?? 'null', PREFS_KEY))

test('el diálogo abre, togglea coverage, persiste v5 y cierra con Esc', async ({ page }) => {
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  // D36: prefs-open se mudó al menú de capas
  await page.getByTestId('toolbar-more').click()
  await page.getByTestId('prefs-open').click() // único click, post-networkidle
  await expect(page.getByTestId('prefs-dialog')).toBeVisible()

  await page.getByTestId('pref-coverage').click() // único click (toggle con efecto)
  await expect(async () => {
    const prefs = await readPrefs(page)
    expect(prefs.v).toBe(5)
    expect(prefs.coverage).toBe(false)
  }).toPass({ timeout: 5000 })

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('prefs-dialog')).not.toBeVisible()
})

test('prefs sembradas se aplican: unidades SI y reloj UTC (camino no-default)', async ({ page }) => {
  await seedPrefs(page, {
    v: 2,
    site: mesoRaster.site_id,
    product: mesoRaster.product_code,
    opacity: 0.8,
    base: 'osm',
    coverage: true,
    units: 'si',
    clock: 'utc',
    animationFrames: 12,
  })
  await gotoHydrated(page, viewerUrl(mesoRaster, 'base=off&layers=cells&panel=cells'))

  // tabla de celdas en SI
  await expect(page.locator('[data-testid=cell-table] thead')).toContainText('Alt (km)')
  // reloj utc: la meta del raster vuelve al sufijo Z histórico
  await expectVolTime(page, formatFullParts(mesoRaster.vol_time, 'utc'))
})

test('sin prefs guardadas aplica el default: hora local en la meta', async ({ page }) => {
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)
  await expectVolTime(page, local(t))
})

test('migración: un v1 guardado arranca con defaults nuevos y el primer cambio escribe v5', async ({ page }) => {
  await seedPrefs(page, {
    v: 1,
    site: series.site,
    product: series.product,
    opacity: 0.5,
    base: 'osm',
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  // defaults nuevos activos (clock local)
  await expectVolTime(page, local(t))

  // primer cambio materializa v5 conservando lo guardado en v1
  await page.getByTestId('toolbar-more').click()
  await page.getByTestId('prefs-open').click()
  await page.getByTestId('pref-units-si').click()
  await expect(async () => {
    const prefs = await readPrefs(page)
    expect(prefs).toMatchObject({ v: 5, opacity: 0.5, units: 'si', clock: 'local', smooth: false, smoothRadius: 1, showPalette: true })
  }).toPass({ timeout: 5000 })
})

test('migración: un v2 guardado (pre-smooth) arranca con smooth off y el primer cambio escribe v5', async ({ page }) => {
  await seedPrefs(page, {
    v: 2,
    site: series.site,
    product: series.product,
    opacity: 0.8,
    base: 'osm',
    coverage: true,
    units: 'imperial',
    clock: 'local',
    animationFrames: 12,
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  // D36: smooth-toggle se mudó al menú de capas (antes siempre visible en el aside)
  await page.getByTestId('layers-menu-toggle').click()
  await expect(page.getByTestId('smooth-toggle')).not.toBeChecked()

  await page.getByTestId('smooth-toggle').click() // único click (toggle con efecto)
  await expect(async () => {
    const prefs = await readPrefs(page)
    expect(prefs).toMatchObject({ v: 5, opacity: 0.8, coverage: true, smooth: true, smoothRadius: 1, showPalette: true })
  }).toPass({ timeout: 5000 })
})

test('migración: un v3 guardado (pre-smoothRadius) arranca con radio 1 y el selector persiste el cambio', async ({ page }) => {
  await seedPrefs(page, {
    v: 3,
    site: series.site,
    product: series.product,
    opacity: 0.8,
    base: 'osm',
    coverage: true,
    units: 'imperial',
    clock: 'local',
    animationFrames: 12,
    smooth: true,
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  // D36: smooth-radius-select se mudó al menú de capas
  await page.getByTestId('layers-menu-toggle').click()
  const select = page.getByTestId('smooth-radius-select')
  await expect(select).toHaveValue('1')

  // <select>: acción idempotente — reintento seguro ante la carrera de hidratación
  await expect(async () => {
    await select.selectOption('4')
    await expect(select).toHaveValue('4')
  }).toPass({ timeout: 10_000 })

  await expect(async () => {
    const prefs = await readPrefs(page)
    expect(prefs).toMatchObject({ v: 5, smooth: true, smoothRadius: 4 })
  }).toPass({ timeout: 5000 })
})

test('migración: un v4 guardado (pre-showPalette) arranca con la paleta activada y el toggle persiste el cambio', async ({ page }) => {
  await seedPrefs(page, {
    v: 4,
    site: series.site,
    product: series.product,
    opacity: 0.8,
    base: 'osm',
    coverage: true,
    units: 'imperial',
    clock: 'local',
    animationFrames: 12,
    smooth: false,
    smoothRadius: 1,
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  await page.getByTestId('layers-menu-toggle').click()
  await expect(page.getByTestId('show-palette-toggle')).toBeChecked()
  // D62: la leyenda vive en su tarjeta en escritorio y dentro de la hoja del
  // tiempo en móvil — dos nodos en el árbol, uno visible según el ancho.
  await expect(page.getByTestId('legend-card')).toBeVisible()

  await page.getByTestId('show-palette-toggle').click() // único click (toggle con efecto)
  await expect(page.getByTestId('legend-card')).toBeHidden()
  await expect(async () => {
    const prefs = await readPrefs(page)
    expect(prefs).toMatchObject({ v: 5, smooth: false, smoothRadius: 1, showPalette: false })
  }).toPass({ timeout: 5000 })
})

test('selector de mapa base: refleja ?base= en la URL y persiste en prefs', async ({ page }) => {
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  // D36: el mapa base vive en el menú de capas; D62 lo pasó de <select> a
  // miniaturas. Elegir una es una acción con efecto: se espera a que la hoja
  // esté visible (señal de que ya hidrató) y se hace un solo click.
  await page.getByTestId('layers-menu-toggle').click()
  await expect(page.getByTestId('layers-menu')).toBeVisible()
  await page.getByTestId('base-option-carto-voyager').click()
  await expect(page).toHaveURL(/base=carto-voyager/)

  await expect(async () => {
    expect((await readPrefs(page)).base).toBe('carto-voyager')
  }).toPass({ timeout: 5000 })
})

test('coverage off sembrado: el viewer arranca sin la máscara y el toggle la restaura', async ({ page }) => {
  await seedPrefs(page, {
    v: 2,
    site: series.site,
    product: series.product,
    opacity: 0.8,
    base: 'osm',
    coverage: false,
    units: 'imperial',
    clock: 'local',
    animationFrames: 12,
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  await page.getByTestId('toolbar-more').click()
  await page.getByTestId('prefs-open').click()
  const checkbox = page.getByTestId('pref-coverage')
  await expect(checkbox).not.toBeChecked()
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await expect(async () => {
    expect((await readPrefs(page)).coverage).toBe(true)
  }).toPass({ timeout: 5000 })
})

// ── Tema claro/oscuro (D62) ───────────────────────────────────────────────
// Clave propia `lamula:theme`, aparte de `lamula:prefs`: la lee un script de
// <head> antes de hidratar para que no parpadee, y ese script no puede
// ejecutar la validación versionada de las prefs.
const THEME_KEY = 'lamula:theme'

const readTheme = (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), THEME_KEY)

const htmlIsDark = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains('dark'))

test('el tema se cambia en caliente y persiste en su propia clave', async ({ page }) => {
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  await page.getByTestId('toolbar-more').click()
  await page.getByTestId('prefs-open').click() // único click, post-networkidle
  await expect(page.getByTestId('prefs-dialog')).toBeVisible()

  // El proyecto de Playwright no fuerza colorScheme, así que el sistema es
  // claro: 'Automático' arranca en claro.
  expect(await htmlIsDark(page)).toBe(false)

  await page.getByTestId('pref-theme-dark').click() // click con efecto: uno solo
  await expect(async () => {
    expect(await htmlIsDark(page)).toBe(true)
    expect(await readTheme(page)).toBe('dark')
  }).toPass({ timeout: 5000 })

  // Y las prefs de display siguen en su clave, sin contaminarse con el tema.
  const prefs = await readPrefs(page)
  expect(prefs === null || prefs.theme === undefined).toBe(true)
})

test('tema oscuro sembrado: sin parpadeo al cargar y mapa base oscuro por defecto', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key!, 'dark'), THEME_KEY)
  const t = series.times[1]
  await page.goto(`/${series.site}/${series.product}/${isoToPath(t)}`)

  // La clase ya está puesta por el script de <head>: no hace falta esperar a
  // que hidrate. Si esto falla, el usuario ve un flash blanco.
  expect(await htmlIsDark(page)).toBe(true)

  // Sin prefs guardadas, el mapa base por defecto sigue al tema (D62).
  await expect(page).toHaveURL(/base=carto-dark/, { timeout: 10_000 })
})

test('una elección guardada de mapa base gana al tema', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key!, 'dark'), THEME_KEY)
  await seedPrefs(page, {
    v: 5,
    site: series.site,
    product: series.product,
    opacity: 0.8,
    base: 'carto-voyager',
    coverage: true,
    units: 'imperial',
    clock: 'local',
    animationFrames: 12,
    smooth: false,
    smoothRadius: 1,
    showPalette: true,
  })
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)

  await expect(page).toHaveURL(/base=carto-voyager/, { timeout: 10_000 })
})

test('?base= en la URL gana a todo lo demás', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key!, 'dark'), THEME_KEY)
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}?base=carto-positron`)

  await expect(page.getByTestId('radar-map')).toBeVisible()
  await expect(page).toHaveURL(/base=carto-positron/)
})
