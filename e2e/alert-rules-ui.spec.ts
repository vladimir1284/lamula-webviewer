// Gestión de reglas desde la interfaz (D64, A2). Chromium headless deniega
// siempre las notificaciones, así que el permiso y el PushManager se simulan;
// la API, el formulario y la máquina son los reales.
import { type Page, expect, test } from '@playwright/test'
import { series, siteIds } from '../tests/helpers/derive'

// Mapa WebGL por software más el recorrido completo: 24 s medidos en esta caja,
// demasiado cerca de los 30 s por defecto.
test.describe.configure({ timeout: 90_000 })

// Los `addInitScript` corren en cada carga: `permission` sobrevive a un reload.
async function fakePush(page: Page, permission: 'granted' | 'denied', id: string) {
  await page.addInitScript(({ permission, endpoint }) => {
    let asked = localStorage.getItem('test:asked') === '1'
    Object.defineProperty(Notification, 'permission', {
      get: () => (asked ? permission : 'default'),
    })
    Notification.requestPermission = async () => {
      asked = true
      localStorage.setItem('test:asked', '1')
      return permission
    }
    let live = localStorage.getItem('test:sub') === '1'
    const key = new Uint8Array([1, 2, 3, 4]).buffer
    const sub = {
      endpoint,
      getKey: () => key,
      toJSON: () => ({ endpoint, keys: { p256dh: 'AQIDBA', auth: 'AQIDBA' } }),
      unsubscribe: async () => {
        live = false
        localStorage.removeItem('test:sub')
        return true
      },
    }
    PushManager.prototype.getSubscription = async () => (live ? sub : null) as unknown as PushSubscription
    PushManager.prototype.subscribe = async () => {
      live = true
      localStorage.setItem('test:sub', '1')
      return sub as unknown as PushSubscription
    }
  }, { permission, endpoint: `https://push.example/ui-${id}` })
}

async function openAlerts(page: Page, mobile: boolean) {
  await page.goto(`/${series.site}/${series.product}`)
  await page.waitForLoadState('networkidle')
  if (mobile) {
    await page.getByTestId('more-menu-toggle').click()
    await page.getByTestId('alerts-open-mobile').click()
  }
  else {
    await page.getByTestId('toolbar-more').click()
    await page.getByTestId('alerts-open').click()
  }
  await expect(page.getByTestId('alerts-dialog')).toBeVisible()
}

for (const [name, viewport] of [
  ['escritorio', { width: 1280, height: 800 }],
  ['móvil', { width: 360, height: 740 }],
] as const) {
  test.describe(`reglas de aviso en ${name}`, () => {
    test.use({ viewport })
    const mobile = viewport.width < 768

    test('activar, crear, editar, pausar, borrar y desactivar', async ({ page }) => {
      await fakePush(page, 'granted', `ciclo-${viewport.width}`)
      await openAlerts(page, mobile)

      // Activar lleva directo a la primera regla.
      await page.getByTestId('alerts-toggle').click()
      await expect(page.getByTestId('alert-rule-form')).toBeVisible()
      await expect(page.getByTestId('rule-save')).toBeDisabled()
      await page.getByTestId('rule-map-center').click()
      await expect(page.getByTestId('rule-point')).toContainText(series.site)
      // Un campo vaciado vuelve a su valor, y uno pasado de rango se acota.
      await page.getByTestId('rule-radius').fill('')
      await page.getByTestId('rule-radius').blur()
      await expect(page.getByTestId('rule-radius')).toHaveValue('30')
      await page.getByTestId('rule-radius').fill('9999')
      await page.getByTestId('rule-radius').blur()
      await expect(page.getByTestId('rule-radius')).toHaveValue('460')
      const overflow = await page.getByTestId('alerts-dialog').evaluate(el => el.scrollWidth - el.clientWidth)
      expect(overflow).toBeLessThanOrEqual(0)
      await page.getByTestId('rule-save').click()
      const rules = page.getByTestId('alert-rule')
      await expect(rules).toHaveCount(1)

      await page.getByTestId('rule-edit').click()
      await page.getByTestId('rule-name').fill('Finca')
      await page.getByTestId('rule-scope-site').click()
      await page.getByTestId('rule-site').selectOption(siteIds.at(-1)!)
      await page.getByTestId('rule-quiet').check()
      await expect(page.getByTestId('rule-tvs-ignores-quiet')).toBeChecked()
      await page.getByTestId('rule-tvs-ignores-quiet').uncheck()
      await page.getByTestId('rule-save').click()
      await expect(rules).toContainText('Finca')
      await expect(rules).toContainText(siteIds.at(-1)!)

      // Lo guardado sobrevive a una recarga, no solo a la sesión.
      await openAlerts(page, mobile)
      await page.getByTestId('rule-edit').click()
      await expect(page.getByTestId('rule-tvs-ignores-quiet')).not.toBeChecked()
      await page.getByTestId('rule-cancel').click()

      await page.getByTestId('rule-toggle').click()
      await expect(rules).toContainText('En pausa')

      await page.getByTestId('rule-delete').click()
      await page.getByTestId('rule-delete-confirm').click()
      await expect(page.getByTestId('alerts-no-rules')).toBeVisible()

      await page.getByTestId('alerts-toggle').click()
      await page.getByTestId('alerts-off').click()
      await expect(page.getByTestId('alerts-status')).toContainText('desactivados')
    })
  })
}

test('permiso denegado: lo explica y no ofrece crear reglas', async ({ page }) => {
  await fakePush(page, 'denied', 'denegado')
  await openAlerts(page, false)
  await page.getByTestId('alerts-toggle').click()
  await expect(page.getByTestId('alerts-blocked')).toBeVisible()
  await expect(page.getByTestId('alert-rule-form')).toHaveCount(0)
})

test('si guardar falla, lo escrito sigue en el formulario y se puede reintentar', async ({ page }) => {
  await fakePush(page, 'granted', 'sin-red')
  await openAlerts(page, false)
  await page.getByTestId('alerts-toggle').click()
  await page.getByTestId('rule-name').fill('Casa de la playa')
  await page.getByTestId('rule-map-center').click()

  await page.route('**/api/alerts/rules', route =>
    route.request().method() === 'POST' ? route.abort() : route.continue())
  await page.getByTestId('rule-save').click()
  await expect(page.getByTestId('rule-failed')).toBeVisible()
  await expect(page.getByTestId('rule-name')).toHaveValue('Casa de la playa')

  await page.unroute('**/api/alerts/rules')
  await page.getByTestId('rule-save').click()
  await expect(page.getByTestId('alert-rule')).toHaveCount(1)
})

test('las flechas dentro del formulario no cambian de volumen', async ({ page }) => {
  await fakePush(page, 'granted', 'teclado')
  await openAlerts(page, false)
  await page.getByTestId('alerts-toggle').click()
  const url = page.url()

  await page.getByTestId('rule-scope-point').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByTestId('rule-scope-site')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('rule-name').focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  // El salto de volumen navega; darle tiempo a hacerlo si fuera a ocurrir.
  await page.waitForTimeout(500)
  expect(page.url()).toBe(url)

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('alerts-dialog')).toBeHidden()
})
