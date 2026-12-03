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

test('el selector de radares se puebla desde el DAL (modo fixture)', async ({ page }) => {
  await gotoHydrated(page, '/')
  // abrir el chip es un toggle con efecto real (D36) — un solo click tras
  // networkidle, no reintentos (mismo hallazgo que el <select> de abajo,
  // pero acá reintentar podría cerrar el chip si el primer click sí pegó)
  await page.getByTestId('radar-chip-toggle').click()
  const select = page.getByTestId('radar-select')
  await expect(select).toBeVisible()
  for (const radar of radars) {
    await expect(
      select.locator('option', { hasText: radar.icao ?? radar.site_id }),
    ).toHaveCount(1)
  }
})

test('el viewer muestra leyenda y metadata del raster más cercano', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('legend')).toBeVisible()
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
  // D36: el <select> vive detrás del toggle del chip — abrirlo es un click
  // aparte (toggle con efecto, un solo intento tras networkidle) ANTES del
  // toPass de abajo; reintentar el toggle dentro del toPass lo cerraría de
  // nuevo si el primer click sí pegó.
  await page.getByTestId('radar-chip-toggle').click()
  // La app SSR es una página async (varios useFetch top-level): justo tras
  // el goto, la hidratación puede seguir en curso y el 'change' nativo
  // llega antes de que Vue adjunte su listener (se pierde sin error, y la
  // hidratación revierte el <select> a su valor SSR). toPass reintenta la
  // interacción hasta que la app está hidratada — no es una espera fija.
  await expect(async () => {
    await page.getByTestId('radar-select').selectOption(otherSite)
    await expect(page).toHaveURL(new RegExp(`/${otherSite}/${series.product}/`), { timeout: 500 })
  }).toPass({ timeout: 5000 })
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

test('los selectores se esconden solos a los pocos segundos', async ({ page }) => {
  await gotoHydrated(page, '/')
  await page.getByTestId('radar-chip-toggle').click()
  await expect(page.getByTestId('radar-select')).toBeVisible()
  // mover el puntero fuera del panel para que corra el temporizador
  await page.mouse.move(600, 500)
  await expect(page.getByTestId('radar-select')).toBeHidden({ timeout: 8000 })
})
