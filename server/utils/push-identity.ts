// Identidad del dispositivo en las rutas de reglas.
//
// No hay cuentas (misma postura que el feedback, decisión 39). El sujeto es el
// dispositivo, y lo que lo identifica es su `endpoint` de Web Push, que ya es
// único por (navegador, origen) y que solo conoce ese navegador.
//
// Va en una CABECERA y no en la URL a propósito: el endpoint es, de hecho, una
// credencial portadora —quien lo tenga puede leer y borrar las reglas de ese
// dispositivo—, y una URL acaba en los logs de acceso del proxy, en el
// historial y en la cabecera `Referer`. Una cabecera no.
//
// Lo que esto NO es: autenticación fuerte. Sin cuentas, cualquier portador del
// endpoint es el dispositivo. Es el mismo trato que `useFeedbackIdentity.ts` y
// el coste declarado de no pedir registro.
import type { H3Event } from 'h3'
import type { AlertsDal, PushDevice } from '../dal/alerts-types'
import { hashEndpoint } from './push'

export const PUSH_ENDPOINT_HEADER = 'x-push-endpoint'

/** Tope del endpoint, el mismo que valida `zPushSubscriptionInput`. */
const MAX_ENDPOINT_LEN = 2000

/**
 * Máximo de reglas por dispositivo. Sin cuentas no hay a quién cobrarle una
 * tabla llena: un tope bajo y visible es más honesto que un rate-limit que
 * solo retrasa el problema. 20 cubre de sobra «mi casa, mi finca, el colegio».
 */
export const MAX_RULES_PER_DEVICE = 20

/**
 * Dispositivo de la petición, o error HTTP.
 *
 * 401 si falta la cabecera; 404 si el endpoint no está registrado. Son casos
 * distintos y el cliente reacciona distinto: el segundo significa «vuelve a
 * suscribirte», no «no tienes permiso».
 */
export async function requireDevice(event: H3Event, dal: AlertsDal): Promise<PushDevice> {
  const endpoint = getHeader(event, PUSH_ENDPOINT_HEADER)

  if (!endpoint || endpoint.length > MAX_ENDPOINT_LEN) {
    throw createError({
      statusCode: 401,
      statusMessage: `Falta la cabecera ${PUSH_ENDPOINT_HEADER} o es inválida`,
    })
  }

  const device = await dal.getDevice(hashEndpoint(endpoint))
  if (!device) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Dispositivo no registrado; vuelve a suscribirte',
    })
  }

  return device
}
