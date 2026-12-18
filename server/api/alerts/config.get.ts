// GET /api/alerts/config — lo que el cliente necesita antes de suscribirse:
// la clave pública VAPID y si el servidor puede enviar. Sin par de claves
// configurado, `enabled` es false y la UI no ofrece activar alertas.
import { resolveVapid } from '../../utils/push'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  const vapid = resolveVapid(config)

  setResponseHeader(event, 'Cache-Control', 'no-store')
  return {
    enabled: vapid !== null,
    // Solo la pública: es la que el navegador necesita como
    // `applicationServerKey`. La privada nunca sale del servidor.
    publicKey: vapid?.publicKey ?? null,
  }
})
