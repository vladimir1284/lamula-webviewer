// `usePushSubscription` y la trampa de A0: tocar el permiso de notificaciones
// revoca la suscripción, el servidor borra la fila al recibir el 404/410 y el
// dispositivo deja de recibir en silencio. La defensa es guardar la INTENCIÓN
// del usuario aparte y reconciliarla en cada arranque, y eso es lo que se
// prueba aquí — no el transporte, que es del navegador.
import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePushSubscription } from '~/composables/usePushSubscription'

const STORAGE_KEY = 'lamula:alerts'
const ENDPOINT_KEY = 'lamula:alerts-endpoint'
const ENDPOINT = 'https://push.example/abc'

interface Harness {
  permission: NotificationPermission
  requested: NotificationPermission
  existingSub: boolean
  config: { enabled: boolean, publicKey: string | null }
  fetchCalls: { url: string, method: string, body?: Record<string, unknown> }[]
  subscribeCalls: number
  unsubscribeCalls: number
  deleteFails: boolean
}

let h: Harness

function fakeSubscription() {
  return {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }),
    unsubscribe: async () => { h.unsubscribeCalls += 1; return true },
  }
}

beforeEach(() => {
  h = {
    permission: 'default',
    requested: 'granted',
    existingSub: false,
    config: { enabled: true, publicKey: 'BN96ANI9IuXbZuEhuCudE0VfAHVjPgW5tFqCM1YgYaJJbTaIHRq7wfE3KY1CP_r491C2ETwd2k47C7B93LZCr2g' },
    fetchCalls: [],
    subscribeCalls: 0,
    unsubscribeCalls: 0,
    deleteFails: false,
  }

  localStorage.clear()

  const pushManager = {
    getSubscription: async () => (h.existingSub ? fakeSubscription() : null),
    subscribe: async () => { h.subscribeCalls += 1; h.existingSub = true; return fakeSubscription() },
  }
  const registration = { pushManager }

  vi.stubGlobal('Notification', {
    get permission() { return h.permission },
    requestPermission: async () => { h.permission = h.requested; return h.requested },
  })
  // Solo tiene que EXISTIR en `window`: el composable comprueba soporte con
  // `'PushManager' in window`, nunca lo instancia.
  vi.stubGlobal('PushManager', function PushManager() {})
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: async () => registration,
      getRegistration: async () => registration,
      ready: Promise.resolve(registration),
    },
  })
  Object.defineProperty(document, 'referrer', { configurable: true, value: '' })

  vi.stubGlobal('$fetch', async (url: string, opts?: { method?: string, body?: Record<string, unknown> }) => {
    const method = opts?.method ?? 'GET'
    h.fetchCalls.push({ url, method, body: opts?.body })
    if (url === '/api/alerts/config') return h.config
    if (url === '/api/alerts/subscribe' && method === 'POST') return { endpointHash: 'hash-del-endpoint' }
    if (url === '/api/alerts/subscribe' && method === 'DELETE') {
      if (h.deleteFails) throw new Error('red caída')
      return {}
    }
    throw new Error(`sin ruta: ${method} ${url}`)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Monta el composable y deja correr el `sync()` de `onMounted`. */
async function setup() {
  let api!: ReturnType<typeof usePushSubscription>
  mount(defineComponent({
    setup() { api = usePushSubscription(); return () => null },
  }))
  await vi.waitFor(() => expect(api.busy.value).toBe(false))
  return api
}

describe('usePushSubscription — arranque', () => {
  it('sin intención guardada no toca la red: un visitante cualquiera no instala el SW', async () => {
    const api = await setup()
    expect(h.fetchCalls).toHaveLength(0)
    expect(api.status.value).toBe('off')
  })

  it('con intención y permiso vivo re-registra solo (idempotente por endpoint_hash)', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    h.permission = 'granted'
    h.existingSub = true

    const api = await setup()
    expect(api.status.value).toBe('on')
    expect(h.fetchCalls.map(c => `${c.method} ${c.url}`)).toEqual([
      'GET /api/alerts/config',
      'POST /api/alerts/subscribe',
    ])
    // Reusa la suscripción existente en vez de crear otra.
    expect(h.subscribeCalls).toBe(0)
  })

  it('con intención y suscripción revocada la rehace en el mismo arranque', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    h.permission = 'granted'
    h.existingSub = false

    const api = await setup()
    expect(h.subscribeCalls).toBe(1)
    expect(api.status.value).toBe('on')
  })

  it('con intención pero permiso retirado queda `lapsed` y NO pide permiso solo', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    h.permission = 'default'

    const api = await setup()
    expect(api.status.value).toBe('lapsed')
    expect(h.fetchCalls).toHaveLength(0)
    expect(h.subscribeCalls).toBe(0)
  })

  it('permiso denegado es `blocked` aunque hubiera intención', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    h.permission = 'denied'
    expect((await setup()).status.value).toBe('blocked')
  })
})

describe('usePushSubscription — alta y baja', () => {
  it('el alta guarda la intención solo si el servidor confirmó', async () => {
    const api = await setup()
    expect(await api.subscribe('es')).toBe(true)
    expect(localStorage.getItem(STORAGE_KEY)).toBe('1')
    expect(api.status.value).toBe('on')

    const post = h.fetchCalls.find(c => c.method === 'POST')!
    expect(post.body).toMatchObject({ endpoint: ENDPOINT, platform: 'web', locale: 'es' })
  })

  it('si el usuario rechaza el permiso no se guarda intención: el arranque no insistirá', async () => {
    h.requested = 'denied'
    const api = await setup()
    expect(await api.subscribe()).toBe(false)
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(api.status.value).toBe('blocked')
  })

  it('sin claves en el servidor no se suscribe ni pide permiso', async () => {
    h.config = { enabled: false, publicKey: null }
    const api = await setup()
    expect(await api.subscribe()).toBe(false)
    expect(api.status.value).toBe('unavailable')
    expect(h.subscribeCalls).toBe(0)
    expect(h.permission).toBe('default')
  })

  it('la baja borra la intención AUNQUE falle la red: apagar debe apagar', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    h.permission = 'granted'
    h.existingSub = true
    const api = await setup()
    expect(api.status.value).toBe('on')

    h.deleteFails = true
    expect(await api.unsubscribe()).toBe(false)
    expect(h.unsubscribeCalls).toBe(1)
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(api.status.value).toBe('off')
  })

  it('un endpoint nuevo presenta el anterior para heredar las reglas', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    localStorage.setItem(ENDPOINT_KEY, 'https://push.example/viejo')
    h.permission = 'granted'

    await setup()

    const post = h.fetchCalls.find(c => c.method === 'POST')!
    expect(post.body).toMatchObject({ endpoint: ENDPOINT, previousEndpoint: 'https://push.example/viejo' })
    expect(localStorage.getItem(ENDPOINT_KEY)).toBe(ENDPOINT)
  })

  it('con el mismo endpoint no hay nada que heredar', async () => {
    localStorage.setItem(STORAGE_KEY, '1')
    localStorage.setItem(ENDPOINT_KEY, ENDPOINT)
    h.permission = 'granted'
    h.existingSub = true

    await setup()

    expect(h.fetchCalls.find(c => c.method === 'POST')!.body).toMatchObject({ previousEndpoint: null })
  })

  it('la baja tras una rotación borra el endpoint vivo y el anterior', async () => {
    localStorage.setItem(ENDPOINT_KEY, 'https://push.example/viejo')
    h.existingSub = true
    const api = await setup()

    await api.unsubscribe()

    expect(h.fetchCalls.filter(c => c.method === 'DELETE').map(c => c.body!.endpoint))
      .toEqual([ENDPOINT, 'https://push.example/viejo'])
  })

  it('la baja sin suscripción viva borra igual la fila caducada del servidor', async () => {
    localStorage.setItem(ENDPOINT_KEY, 'https://push.example/viejo')
    const api = await setup()

    await api.unsubscribe()

    expect(h.fetchCalls.find(c => c.method === 'DELETE')!.body).toEqual({ endpoint: 'https://push.example/viejo' })
    expect(localStorage.getItem(ENDPOINT_KEY)).toBeNull()
  })

  it('dentro de la TWA la plataforma se marca android', async () => {
    Object.defineProperty(document, 'referrer', {
      configurable: true,
      value: 'android-app://com.ladetec.webviewer',
    })
    const api = await setup()
    await api.subscribe()
    expect(h.fetchCalls.find(c => c.method === 'POST')!.body).toMatchObject({ platform: 'android' })
  })
})
