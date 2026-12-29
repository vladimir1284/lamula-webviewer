// Panel de avisos contra el servidor real en modo fixture. Las entregas fallan
// a propósito (`push.example` no existe): lo que se prueba es quién puede
// recibir y qué cuenta el panel, no el push service.
import { type APIRequestContext, type Page, expect, test } from '@playwright/test'

const P256DH = 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'
const AUTH = 'tBHItJI5svbpez7KI4CCXg'

async function device(request: APIRequestContext, name: string) {
  const endpoint = `https://push.example/admin-${name}`
  const res = await request.post('/api/alerts/subscribe', {
    data: { endpoint, keys: { p256dh: P256DH, auth: AUTH }, locale: 'es' },
  })
  const { endpointHash } = await res.json() as { endpointHash: string }
  return { endpointHash, code: endpointHash.slice(0, 8), headers: { 'x-push-endpoint': endpoint } }
}

/**
 * Estado HTTP de una llamada hecha por el NAVEGADOR. La cookie de sesión es
 * `Secure`: Chromium la manda a 127.0.0.1 por http, `page.request` no.
 */
const post = (page: Page, url: string, body: unknown, type = 'application/json') =>
  page.evaluate(async ([u, b, t]) =>
    (await fetch(u!, { method: 'POST', headers: { 'content-type': t! }, body: b })).status,
  [url, JSON.stringify(body), type])

async function login(page: Page) {
  await page.goto('/admin/login')
  expect(await post(page, '/api/admin/login', { password: 'e2e-admin' })).toBe(200)
}

test('sin sesión, ninguna ruta del panel responde', async ({ request }) => {
  expect((await request.get('/api/admin/alerts')).status()).toBe(401)
  expect((await request.post('/api/admin/alerts/test', { data: {} })).status()).toBe(401)
  expect((await request.post('/api/admin/alerts/simulate', { data: {} })).status()).toBe(401)
  expect((await request.put('/api/admin/alerts/devices/x', { data: {} })).status()).toBe(401)
})

test('una prueba sin destinatario o a quien no es tester se rechaza', async ({ page }) => {
  const d = await device(page.request, 'no-tester')
  await login(page)
  const text = { title: 't', body: 'b' }
  expect(await post(page, '/api/admin/alerts/test', text)).toBe(400)
  expect(await post(page, '/api/admin/alerts/test', { ...text, endpointHashes: [d.endpointHash] })).toBe(403)
  // Sin preflight no hay petición: cierra el CSRF desde un subdominio hermano.
  expect(await post(page, '/api/admin/alerts/test', text, 'text/plain')).toBe(415)

  const { id } = await (await page.request.post('/api/alerts/rules', {
    headers: d.headers,
    data: { name: 'x', scope: 'site', siteId: 'BYX', triggers: { cellDbz: { enabled: true } } },
  })).json()
  expect(await post(page, '/api/admin/alerts/simulate', { ruleId: id, trigger: 'cell_dbz' })).toBe(403)
})

test('marcar un tester, simular bajo el umbral y simular de verdad', async ({ page }) => {
  const d = await device(page.request, 'tester')
  await page.request.post('/api/alerts/rules', {
    headers: d.headers,
    data: { name: 'Regla del panel', scope: 'site', siteId: 'BYX', triggers: { cellDbz: { enabled: true, minDbz: 55 } } },
  })
  await login(page)
  page.on('dialog', dialog => dialog.accept())
  await page.goto('/admin/alerts')

  const row = page.locator(`[data-testid=alerts-device][data-code="${d.code}"]`)
  await row.getByTestId('device-tester').check()
  await row.getByTestId('device-label').fill('Pixel de Ana')
  await row.getByTestId('device-save').click()

  await page.getByTestId('sim-rule').selectOption({ label: 'Pixel de Ana — Regla del panel' })
  await page.getByTestId('sim-dbz').fill('40')
  await page.getByTestId('sim-send').click()
  await expect(page.getByTestId('sim-outcome')).toContainText('No disparó')

  await page.getByTestId('sim-dbz').fill('')
  await page.getByTestId('sim-send').click()
  await expect(page.getByTestId('sim-outcome')).toContainText('la entrega falló', { timeout: 20_000 })
  await expect(page.getByTestId('alerts-history')).toContainText('PRUEBA · Celda intensa — BYX')

  await page.getByRole('checkbox', { name: 'Pixel de Ana' }).check()
  await page.getByTestId('delivery-send').click()
  await expect(page.getByTestId('delivery-outcome')).toHaveText('Entregadas 0 de 1.', { timeout: 20_000 })
})
