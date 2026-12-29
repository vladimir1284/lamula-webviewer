// CRUD de reglas contra el servidor real en modo fixture (DAL en memoria).
// Lo que se prueba aquí y no en unit: el enrutado, la cabecera de identidad y
// los códigos HTTP. La lógica de cada disparador vive en los tests unitarios.
import { expect, test } from '@playwright/test'
import { siteIds } from '../tests/helpers/derive'

const ENDPOINT = 'https://push.example/dispositivo-de-prueba-alert-rules'
const OTHER_ENDPOINT = 'https://push.example/otro-dispositivo-alert-rules'

const subscribe = async (request: import('@playwright/test').APIRequestContext, endpoint: string): Promise<string> => {
  const res = await request.post('/api/alerts/subscribe', {
    data: { endpoint, keys: { p256dh: 'p256dh-de-prueba', auth: 'auth-de-prueba' }, platform: 'web', locale: 'es' },
  })
  expect(res.status()).toBe(201)
  return (await res.json()).endpointHash
}

const rule = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  name: 'Mi finca',
  scope: 'point',
  siteId: siteIds[0],
  lat: 25,
  lon: -80,
  radiusKm: 30,
  triggers: { cellDbz: { enabled: true, minDbz: 55 } },
  ...over,
})

const auth = (endpoint = ENDPOINT): Record<string, string> => ({ 'x-push-endpoint': endpoint })

test('sin la cabecera de identidad, listar da 401', async ({ request }) => {
  const res = await request.get('/api/alerts/rules')
  expect(res.status()).toBe(401)
})

test('con un endpoint no registrado da 404, no 401', async ({ request }) => {
  // Son casos distintos y el cliente reacciona distinto: 404 significa
  // «vuelve a suscribirte», no «no tienes permiso».
  const res = await request.get('/api/alerts/rules', {
    headers: auth('https://push.example/jamas-registrado'),
  })
  expect(res.status()).toBe(404)
})

test('re-suscribirse con otro endpoint conserva las reglas', async ({ request }) => {
  const before = 'https://push.example/rota-antes'
  const after = 'https://push.example/rota-despues'
  await subscribe(request, before)
  await request.post('/api/alerts/rules', { headers: auth(before), data: rule() })

  const res = await request.post('/api/alerts/subscribe', {
    data: { endpoint: after, keys: { p256dh: 'p', auth: 'a' }, previousEndpoint: before },
  })
  expect(res.status()).toBe(201)

  const { rules } = await (await request.get('/api/alerts/rules', { headers: auth(after) })).json()
  expect(rules).toHaveLength(1)
  expect((await request.get('/api/alerts/rules', { headers: auth(before) })).status()).toBe(404)
})

test('ciclo completo: crear, listar, editar y borrar', async ({ request }) => {
  await subscribe(request, ENDPOINT)

  const created = await request.post('/api/alerts/rules', { headers: auth(), data: rule() })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  expect(id).toMatch(/^\d+$/)

  const listed = await (await request.get('/api/alerts/rules', { headers: auth() })).json()
  const mine = listed.rules.find((r: { id: string }) => r.id === id)
  expect(mine).toBeTruthy()
  expect(mine.name).toBe('Mi finca')
  // Los umbrales que no se mandan salen con su valor por defecto.
  expect(mine.triggers.cellDbz.minDbz).toBe(55)
  expect(mine.triggers.tvs.enabled).toBe(true)

  const edited = await request.put(`/api/alerts/rules/${id}`, {
    headers: auth(),
    data: rule({ name: 'Finca (renombrada)', radiusKm: 50 }),
  })
  expect(edited.status()).toBe(200)

  const after = await (await request.get('/api/alerts/rules', { headers: auth() })).json()
  const updated = after.rules.find((r: { id: string }) => r.id === id)
  expect(updated.name).toBe('Finca (renombrada)')
  expect(updated.radiusKm).toBe(50)

  expect((await request.delete(`/api/alerts/rules/${id}`, { headers: auth() })).status()).toBe(200)

  const gone = await (await request.get('/api/alerts/rules', { headers: auth() })).json()
  expect(gone.rules.find((r: { id: string }) => r.id === id)).toBeUndefined()
})

test('un dispositivo no puede editar ni borrar la regla de otro', async ({ request }) => {
  await subscribe(request, ENDPOINT)
  await subscribe(request, OTHER_ENDPOINT)

  const { id } = await (await request.post('/api/alerts/rules', { headers: auth(), data: rule() })).json()

  // 404 y no 403: decir «existe pero no es tuya» confirmaría el id ajeno.
  const edit = await request.put(`/api/alerts/rules/${id}`, {
    headers: auth(OTHER_ENDPOINT),
    data: rule({ name: 'secuestrada' }),
  })
  expect(edit.status()).toBe(404)

  const del = await request.delete(`/api/alerts/rules/${id}`, { headers: auth(OTHER_ENDPOINT) })
  expect(del.status()).toBe(404)

  // Y la regla sigue intacta para su dueño.
  const listed = await (await request.get('/api/alerts/rules', { headers: auth() })).json()
  expect(listed.rules.find((r: { id: string }) => r.id === id).name).toBe('Mi finca')

  await request.delete(`/api/alerts/rules/${id}`, { headers: auth() })
})

test('una regla de punto sin lat/lon se rechaza con 400', async ({ request }) => {
  await subscribe(request, ENDPOINT)
  const res = await request.post('/api/alerts/rules', {
    headers: auth(),
    data: rule({ lat: undefined, lon: undefined }),
  })
  expect(res.status()).toBe(400)
})

test('un radar inexistente se rechaza con 422', async ({ request }) => {
  await subscribe(request, ENDPOINT)
  const res = await request.post('/api/alerts/rules', {
    headers: auth(),
    data: rule({ siteId: 'XXX' }),
  })
  // Guardarla sería peor: una regla que nunca dispara no se distingue de una
  // que funciona y no ha tenido ocasión.
  expect(res.status()).toBe(422)
})

test('un id malformado se rechaza con 400 y no llega a la base', async ({ request }) => {
  await subscribe(request, ENDPOINT)
  const res = await request.delete('/api/alerts/rules/1;DROP', { headers: auth() })
  expect(res.status()).toBe(400)
})

test('la lista de reglas no se cachea', async ({ request }) => {
  await subscribe(request, ENDPOINT)
  const res = await request.get('/api/alerts/rules', { headers: auth() })
  expect(res.headers()['cache-control']).toContain('no-store')
})
