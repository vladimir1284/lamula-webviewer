// Suscripción a notificaciones push del navegador (decisión 64, fases A0 y A2).
//
// Registra el service worker A PETICIÓN, no en el arranque: un visitante que
// nunca activa alertas no necesita un SW instalado.
//
// TRAMPA DE A0 que gobierna el diseño de este fichero: tocar el permiso de
// notificaciones del sitio REVOCA la suscripción. El push service devuelve
// 404/410, el servidor caduca la fila (`server/utils/push.ts`) y el dispositivo
// deja de recibir sin que nada se lo diga al usuario. Por eso la intención
// («quiero avisos») se guarda aparte, en localStorage, y `sync()` la reconcilia
// en cada arranque: `subscribe.post.ts` es idempotente por `endpoint_hash`, así
// que re-registrar sale gratis y recupera un endpoint que el navegador rehízo.
// Importes explícitos de `vue` y no por auto-import de Nuxt (patrón ya usado
// en useAutoHidePanel/useFeedbackActor/useSeoPage): sin ellos el composable
// solo se puede ejercitar dentro del runtime de Nuxt, y la reconciliación de
// abajo es justo la lógica que merece un test suelto.
import { computed, onMounted, ref } from 'vue'
import { serializeSubscription, urlBase64ToUint8Array } from '~/utils/push/key'
import type { SerializedSubscription } from '~/utils/push/key'
import type { PushPlatform } from '#shared/contract'

export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported'

/**
 * - `unsupported`: el navegador no trae SW o PushManager (o es SSR).
 * - `unavailable`: el servidor no tiene par VAPID, no puede enviar nada.
 * - `blocked`: el usuario denegó el permiso; no se puede volver a pedir desde
 *   JS, hay que arreglarlo en los ajustes del sitio.
 * - `off`: nunca lo activó, o lo apagó a propósito.
 * - `lapsed`: lo quería y ya no hay suscripción viva. Es el estado que produce
 *   la trampa de A0, y el único que exige explicarle al usuario qué pasó.
 * - `on`: suscrito y registrado en el servidor.
 */
export type PushStatus = 'unsupported' | 'unavailable' | 'blocked' | 'off' | 'lapsed' | 'on'

const SW_URL = '/sw.js'

/** Intención del usuario, no estado del navegador: ver la trampa de A0 arriba. */
const STORAGE_KEY = 'lamula:alerts'

function readWanted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  }
  catch {
    // Safari en navegación privada lanza al tocar localStorage.
    return false
  }
}

function writeWanted(value: boolean): void {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
  }
  catch { /* sin persistencia: la sesión sigue funcionando */ }
}

/**
 * Último endpoint registrado. Cuando el navegador acuña otro, se le presenta al
 * servidor para que las reglas del anterior pasen al nuevo.
 */
const ENDPOINT_KEY = 'lamula:alerts-endpoint'

function readEndpoint(): string | null {
  try {
    return localStorage.getItem(ENDPOINT_KEY)
  }
  catch {
    return null
  }
}

function writeEndpoint(value: string | null): void {
  try {
    if (value) localStorage.setItem(ENDPOINT_KEY, value)
    else localStorage.removeItem(ENDPOINT_KEY)
  }
  catch { /* sin persistencia: solo se pierde la herencia de reglas */ }
}

/**
 * La TWA corre ESTA MISMA web dentro de la app de Android, así que el código es
 * idéntico y solo el origen de la navegación los distingue: Chrome pone
 * `android-app://` en el referrer cuando la abre una Trusted Web Activity.
 * Solo afecta a la columna `platform`, que es informativa.
 */
function detectPlatform(): PushPlatform {
  return document.referrer.startsWith('android-app://') ? 'android' : 'web'
}

export function usePushSubscription() {
  const permission = ref<PushPermission>('unsupported')
  const endpointHash = ref<string | null>(null)
  /** Identifica al dispositivo ante la API de reglas (`x-push-endpoint`). */
  const endpoint = ref<string | null>(null)
  const wanted = ref(false)
  /** `null` mientras no se haya consultado `/api/alerts/config`. */
  const serverEnabled = ref<boolean | null>(null)
  const busy = ref(false)
  const error = ref<string | null>(null)

  const supported = computed(() => permission.value !== 'unsupported')

  const status = computed<PushStatus>(() => {
    if (!supported.value) return 'unsupported'
    if (serverEnabled.value === false) return 'unavailable'
    if (permission.value === 'denied') return 'blocked'
    if (!wanted.value) return 'off'
    return endpointHash.value ? 'on' : 'lapsed'
  })

  function readPermission(): PushPermission {
    if (import.meta.server) return 'unsupported'
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported'
    return Notification.permission as PushPermission
  }

  async function registration(): Promise<ServiceWorkerRegistration> {
    const reg = await navigator.serviceWorker.register(SW_URL)
    // `register()` resuelve antes de que el worker esté activo; sin esperar,
    // `pushManager.subscribe()` puede fallar en la primera visita.
    await navigator.serviceWorker.ready
    return reg
  }

  /** Clave pública del servidor, o `null` si no puede enviar. Cachea el veredicto. */
  async function publicKey(): Promise<string | null> {
    const config = await $fetch<{ enabled: boolean, publicKey: string | null }>(
      '/api/alerts/config',
    )
    serverEnabled.value = config.enabled && Boolean(config.publicKey)
    return serverEnabled.value ? config.publicKey : null
  }

  /**
   * Obtiene (o crea) la suscripción del navegador y la registra en el servidor.
   * NO pide permiso: el llamador decide si ese paso procede, porque
   * `requestPermission()` solo se puede invocar desde un gesto del usuario.
   */
  async function register(key: string, locale?: string): Promise<boolean> {
    const reg = await registration()
    // Reusar la suscripción existente: volver a llamar a `subscribe()` con
    // la misma clave devuelve la misma, pero si la clave VAPID cambió hay
    // que darla de baja primero o el navegador lanza InvalidStateError.
    const existing = await reg.pushManager.getSubscription()
    const sub = existing ?? await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    })

    const payload: SerializedSubscription | null = serializeSubscription(sub)
    if (!payload) {
      error.value = 'incompleteSubscription'
      return false
    }

    const previous = readEndpoint()
    const res = await $fetch<{ endpointHash: string }>('/api/alerts/subscribe', {
      method: 'POST',
      body: {
        ...payload,
        platform: detectPlatform(),
        locale: locale ?? null,
        previousEndpoint: previous && previous !== payload.endpoint ? previous : null,
      },
    })
    // Solo tras confirmar: si el alta falla, el próximo intento aún puede heredar.
    writeEndpoint(payload.endpoint)
    endpoint.value = payload.endpoint
    endpointHash.value = res.endpointHash
    return true
  }

  /**
   * Reconcilia al arrancar, sin pedir permiso ni molestar: si el usuario quería
   * avisos y el permiso sigue concedido, re-registra. Si el permiso ya no está,
   * deja el estado en `lapsed` para que la UI lo explique en vez de callar.
   */
  async function sync(locale?: string): Promise<void> {
    if (!supported.value || !wanted.value || busy.value) return
    if (permission.value !== 'granted') return

    busy.value = true
    error.value = null
    try {
      const key = await publicKey()
      if (!key) return
      await register(key, locale)
    }
    catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
    }
    finally {
      busy.value = false
    }
  }

  onMounted(() => {
    permission.value = readPermission()
    wanted.value = readWanted()
    void sync()
  })

  /** Alta. Devuelve `true` solo si el servidor confirmó el registro. */
  async function subscribe(locale?: string): Promise<boolean> {
    if (!supported.value || busy.value) return false
    busy.value = true
    error.value = null

    try {
      const key = await publicKey()
      if (!key) {
        error.value = 'notConfigured'
        return false
      }

      const granted = await Notification.requestPermission()
      permission.value = granted as PushPermission
      if (granted !== 'granted') return false

      const ok = await register(key, locale)
      // La intención se guarda SOLO si el servidor confirmó: si no, el próximo
      // arranque intentaría re-registrar algo que nunca llegó a existir.
      if (ok) {
        wanted.value = true
        writeWanted(true)
      }
      return ok
    }
    catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      return false
    }
    finally {
      busy.value = false
    }
  }

  /** Baja. Borra en el servidor ANTES de desuscribir en el navegador: al revés,
   * un fallo de red dejaría siempre una fila que limpiar con el primer 410. */
  async function unsubscribe(): Promise<boolean> {
    if (!supported.value || busy.value) return false
    busy.value = true
    error.value = null

    try {
      // La intención se borra primero y pase lo que pase: si el usuario apagó
      // los avisos, el próximo arranque NO debe re-suscribirlo aunque la baja
      // en el servidor falle por red.
      wanted.value = false
      writeWanted(false)

      const reg = await navigator.serviceWorker.getRegistration(SW_URL)
      const sub = await reg?.pushManager.getSubscription()
      // Sin suscripción viva aún puede quedar la fila caducada en el servidor,
      // con las reglas y su ubicación: apagar los avisos también la borra.
      // Son dos si el navegador rotó el endpoint y aún no se había registrado.
      const endpoints = new Set([sub?.endpoint, readEndpoint()].filter(e => e != null))
      try {
        for (const known of endpoints) {
          await $fetch('/api/alerts/subscribe', { method: 'DELETE', body: { endpoint: known } })
        }
        writeEndpoint(null)
      }
      finally {
        // También sin red: con la suscripción muerta no llega ningún aviso, y el
        // servidor caduca la fila con el primer 410.
        await sub?.unsubscribe()
      }
      endpoint.value = null
      endpointHash.value = null
      return true
    }
    catch (err) {
      error.value = err instanceof Error ? err.message : String(err)
      return false
    }
    finally {
      busy.value = false
    }
  }

  return {
    permission,
    supported,
    status,
    endpoint,
    endpointHash,
    wanted,
    busy,
    error,
    subscribe,
    unsubscribe,
    sync,
  }
}
