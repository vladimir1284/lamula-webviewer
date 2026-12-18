// Suscripción a notificaciones push del navegador (decisión 64, fase A0).
//
// Registra el service worker A PETICIÓN, no en el arranque: un visitante que
// nunca activa alertas no necesita un SW instalado. La UI de reglas (fase A2)
// consume esto; aquí no hay nada de reglas todavía, solo alta y baja.
import { serializeSubscription, urlBase64ToUint8Array } from '~/utils/push/key'

export type PushPermission = 'default' | 'granted' | 'denied' | 'unsupported'

const SW_URL = '/sw.js'

export function usePushSubscription() {
  const permission = ref<PushPermission>('unsupported')
  const endpointHash = ref<string | null>(null)
  const busy = ref(false)
  const error = ref<string | null>(null)

  const supported = computed(() => permission.value !== 'unsupported')

  function readPermission(): PushPermission {
    if (import.meta.server) return 'unsupported'
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported'
    return Notification.permission as PushPermission
  }

  onMounted(() => {
    permission.value = readPermission()
  })

  async function registration(): Promise<ServiceWorkerRegistration> {
    const reg = await navigator.serviceWorker.register(SW_URL)
    // `register()` resuelve antes de que el worker esté activo; sin esperar,
    // `pushManager.subscribe()` puede fallar en la primera visita.
    await navigator.serviceWorker.ready
    return reg
  }

  /** Alta. Devuelve `true` solo si el servidor confirmó el registro. */
  async function subscribe(locale?: string): Promise<boolean> {
    if (!supported.value || busy.value) return false
    busy.value = true
    error.value = null

    try {
      const config = await $fetch<{ enabled: boolean, publicKey: string | null }>(
        '/api/alerts/config',
      )
      if (!config.enabled || !config.publicKey) {
        error.value = 'notConfigured'
        return false
      }

      const granted = await Notification.requestPermission()
      permission.value = granted as PushPermission
      if (granted !== 'granted') return false

      const reg = await registration()
      // Reusar la suscripción existente: volver a llamar a `subscribe()` con
      // la misma clave devuelve la misma, pero si la clave VAPID cambió hay
      // que darla de baja primero o el navegador lanza InvalidStateError.
      const existing = await reg.pushManager.getSubscription()
      const sub = existing ?? await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      })

      const payload = serializeSubscription(sub)
      if (!payload) {
        error.value = 'incompleteSubscription'
        return false
      }

      const res = await $fetch<{ endpointHash: string }>('/api/alerts/subscribe', {
        method: 'POST',
        body: { ...payload, platform: 'web', locale: locale ?? null },
      })
      endpointHash.value = res.endpointHash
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

  /** Baja. Borra en el servidor ANTES de desuscribir en el navegador: si el
   * orden fuera el inverso y la red fallara, quedaría una fila huérfana que
   * solo se limpiaría tras el primer 410. */
  async function unsubscribe(): Promise<boolean> {
    if (!supported.value || busy.value) return false
    busy.value = true
    error.value = null

    try {
      const reg = await navigator.serviceWorker.getRegistration(SW_URL)
      const sub = await reg?.pushManager.getSubscription()
      if (!sub) {
        endpointHash.value = null
        return true
      }

      await $fetch('/api/alerts/subscribe', {
        method: 'DELETE',
        body: { endpoint: sub.endpoint },
      })
      await sub.unsubscribe()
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

  return { permission, supported, endpointHash, busy, error, subscribe, unsubscribe }
}
