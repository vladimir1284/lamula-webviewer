import { expect, test } from '@playwright/test'
import { isoToPath } from '../shared/url/time-path'
import { radars, series } from '../tests/helpers/derive'
import { formatFullParts } from '../utils/time-display'

const VIEWER_URL_RE = /\/[A-Z0-9]{3}\/\d+\/\d{8}T\d{6}$/

// default de reloj = hora local (D28): lo esperado se computa con el mismo
// helper y la tz fijada en playwright.config.ts (Intl de Node coincide con
// Chromium para la misma IANA tz)
const local = (t: string) => formatFullParts(t, 'local', 'America/New_York')

// D36: hora/fecha del volumen ahora son dos <dd> separados dentro de
// raster-meta (hora en fuente grande primero, fecha chica debajo) — se
// verifican por testid en vez de un substring único del bloque completo.
async function expectVolTime(page: import('@playwright/test').Page, t: string) {
  const parts = local(t)
  await expect(page.getByTestId('raster-vol-time')).toContainText(parts.time)
  await expect(page.getByTestId('raster-vol-date')).toContainText(parts.date)
}

// D36: el <header>/<h1> fijo desapareció (mapa a pantalla completa); el
// chip flotante de radar/producto es lo primero que renderiza el shell.
async function gotoHydrated(page: import('@playwright/test').Page, url: string) {
  await page.goto(url)
  await page.waitForLoadState('networkidle')
}

// `/` detecta el idioma del navegador; los títulos de este spec son los de es.
test.use({ locale: 'es-ES' })

test('el shell renderiza servido por el runtime de Pages', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('radar-chip-toggle')).toBeVisible()
  // título por radar+producto (D59), no el genérico de la app
  await expect(page).toHaveTitle(/^Radar [A-Z0-9]{3} — .+ · LAMULA$/)
})

test('/ redirige al viewer y materializa el vol_time resuelto en la URL', async ({ page }) => {
  await page.goto('/')
  // redirect client-side a /{site}/{product} y replace al time del closest
  await expect(page).toHaveURL(VIEWER_URL_RE, { timeout: 15_000 })
  await expect(
    page.getByTestId('raster-meta').or(page.getByTestId('raster-empty')),
  ).toBeVisible()
})

test('la hoja de cambiar radar se puebla desde el DAL (modo fixture)', async ({ page }) => {
  await gotoHydrated(page, '/')
  // Abrir la hoja es una acción con efecto real: un solo click tras
  // networkidle, nunca reintentos (carrera de hidratación de siempre).
  await page.getByTestId('radar-chip-toggle').click()
  await expect(page.getByTestId('radar-picker')).toBeVisible()
  for (const radar of radars) {
    await expect(page.getByTestId(`radar-option-${radar.site_id}`)).toHaveCount(1)
  }
})

test('el buscador de la hoja filtra por código de radar', async ({ page }) => {
  await gotoHydrated(page, '/')
  await page.getByTestId('radar-chip-toggle').click()
  const target = radars[0]!
  await page.getByTestId('radar-search').fill(target.site_id)
  await expect(page.getByTestId(`radar-option-${target.site_id}`)).toBeVisible()
  for (const other of radars.filter(r => r.site_id !== target.site_id)) {
    await expect(page.getByTestId(`radar-option-${other.site_id}`)).toHaveCount(0)
  }
})

test('el viewer muestra leyenda y metadata del raster más cercano', async ({ page }) => {
  await page.goto('/')
  // D62: en escritorio la leyenda es una tarjeta propia abajo a la izquierda
  await expect(page.getByTestId('legend-card')).toBeVisible()
  await expect(page.getByTestId('radar-map')).toBeVisible()
  // las fixtures traen rasters recientes → closest resuelve o marca vacío
  await expect(
    page.getByTestId('raster-meta').or(page.getByTestId('raster-empty')),
  ).toBeVisible()
})

test('deep link reproduce el frame exacto (puerta M3)', async ({ page }) => {
  const t = series.times[1]
  const url = `/${series.site}/${series.product}/${isoToPath(t)}`
  await page.goto(url)
  await expectVolTime(page, t)
  // la URL no se reescribe: lo pegado es lo reproducido
  await expect(page).toHaveURL(new RegExp(`${isoToPath(t)}$`))
})

test('day picker: ventana de 72h, día activo marcado, día vacío no navega', async ({ page }) => {
  const t = series.times[1]
  const url = `/${series.site}/${series.product}/${isoToPath(t)}`
  await gotoHydrated(page, url)
  // D36: el DayPicker se mudó al menú de capas (antes siempre visible en el aside)
  await page.getByTestId('layers-menu-toggle').click()

  const active = page.getByTestId(`day-option-${series.day}`)
  await expect(active).toHaveAttribute('aria-pressed', 'true')
  // ventana de 72h ancla a last_seen_at, no a wall-clock: 4 días visibles
  await expect(page.getByTestId('day-picker').getByRole('button')).toHaveCount(4)

  // un día de la ventana sin datos grabados: SELECT_DAY no encuentra a qué
  // frame saltar, la URL no cambia y la timeline muestra el vacío explícito
  const emptyDay = '2026-07-09'
  await page.getByTestId(`day-option-${emptyDay}`).click()
  await expect(page.getByTestId('timeline-empty')).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(t)}$`))
})

test('timeline: un tick por vol_time, click salta al frame exacto', async ({ page }) => {
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(series.times[0])}`)
  const ticks = page.getByTestId('timeline-tick')
  await expect(ticks).toHaveCount(series.times.length)

  const target = series.times[3]
  await page.locator(`[data-testid="timeline-tick"][data-time="${target}"]`).click()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(target)}$`))
  await expectVolTime(page, target)
})

test('timeline: stepping con botones y teclado (←/→), replace en la URL', async ({ page }) => {
  const t1 = series.times[1]
  const t2 = series.times[2]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t1)}`)

  await page.getByTestId('timeline-next').click()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(t2)}$`))
  await expectVolTime(page, t2)

  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL(new RegExp(`${isoToPath(t1)}$`))

  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(new RegExp(`${isoToPath(t2)}$`))
})

test('timeline: extremo real de la serie deshabilita esa dirección (404 silencioso)', async ({ page }) => {
  const first = series.times[0]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(first)}`)
  await expect(page.getByTestId('timeline-prev')).toBeEnabled()

  await page.getByTestId('timeline-prev').click()
  // sin frame anterior en toda la serie grabada: se queda en el mismo frame,
  // sin error visible, y el botón se deshabilita tras la respuesta 404
  await expect(page.getByTestId('timeline-prev')).toBeDisabled()
  await expect(page).toHaveURL(new RegExp(`${isoToPath(first)}$`))
  await expectVolTime(page, first)
})

test('radar sin datos: degradación visible, sin errores de consola (puerta M3)', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  const deadRadar = radars.find(r => r.site_id === 'ICT')!
  await page.goto(`/${deadRadar.site_id}/${series.product}/${isoToPath(series.times[0])}`)

  await expect(page.getByTestId('raster-empty')).toBeVisible()
  await expect(page.getByTestId('timeline-empty')).toBeVisible()
  await expect(page.getByTestId('raster-error')).not.toBeVisible()
  expect(errors).toEqual([])
})

test('cambiar radar navega con push (URL manda)', async ({ page }) => {
  const t = series.times[1]
  await gotoHydrated(page, `/${series.site}/${series.product}/${isoToPath(t)}`)
  const otherSite = radars.find(r => r.site_id !== series.site)!.site_id
  // D62: la elección vive en una hoja propia. Abrirla es una acción con
  // efecto (un solo click tras networkidle); elegir una fila también lo es,
  // así que tampoco se reintenta: se espera a que la hoja esté visible, que
  // es la señal de que la app ya hidrató.
  await page.getByTestId('radar-chip-toggle').click()
  await expect(page.getByTestId('radar-picker')).toBeVisible()
  await page.getByTestId(`radar-option-${otherSite}`).click()
  await expect(page).toHaveURL(new RegExp(`/${otherSite}/${series.product}/`))
})

test('escritorio: el botón de detalles colapsa el panel de estado sin tocar los selectores', async ({ page }) => {
  await gotoHydrated(page, '/')
  await expect(page.getByTestId('raster-meta')).toBeVisible()
  // toggle con efecto: un solo click tras gotoHydrated (networkidle)
  await page.getByTestId('radar-chip-details-toggle').click()
  await expect(page.getByTestId('raster-meta')).toBeHidden()
  await page.getByTestId('radar-chip-details-toggle').click()
  await expect(page.getByTestId('raster-meta')).toBeVisible()
})

test('la hoja de cambiar radar se cierra con su ✕', async ({ page }) => {
  // El auto-ocultado de D58 murió con el panel en línea: una hoja modal no
  // puede desaparecer sola mientras el usuario la está leyendo.
  await gotoHydrated(page, '/')
  await page.getByTestId('radar-chip-toggle').click()
  await expect(page.getByTestId('radar-picker')).toBeVisible()
  await page.getByTestId('radar-picker-close').click()
  await expect(page.getByTestId('radar-picker')).toBeHidden()
})
