// POST /api/alerts/subscribe — alta o renovación de un dispositivo.
// Idempotente por `endpoint_hash`: el navegador puede re-suscribirse en cada
// arranque del service worker sin duplicar filas.
import { zPushSubscriptionInput } from '#shared/contract'
import { useAlertsDal } from '../../dal/alerts'
import { parseBody } from '../../dal/params'
import { resolveClientIp } from '../../utils/feedback-policy'
import { hashEndpoint } from '../../utils/push'
import { checkRateLimit } from '../../utils/rate-limit'

export default defineEventHandler(async (event) => {
  const input = await parseBody(event, zPushSubscriptionInput)

  // Nadie se suscribe 20 veces por hora desde la misma red. Mismo cubo en
  // memoria de proceso que el feedback — válido con réplica única.
  const clientIp = resolveClientIp(
    {
      cfConnectingIp: getHeader(event, 'cf-connecting-ip'),
      forwardedFor: getHeader(event, 'x-forwarded-for'),
    },
    event.node.req.socket.remoteAddress,
  )
  if (!checkRateLimit(`push:${clientIp}`, 20, 3600000)) {
    throw createError({
      statusCode: 429,
      statusMessage: 'Límite de suscripciones excedido para esta red',
    })
  }

  const endpointHash = hashEndpoint(input.endpoint)
  const dal = useAlertsDal(event)
  await dal.upsertDevice(endpointHash, input, getHeader(event, 'user-agent'))
  // Después del alta: la regla referencia al dispositivo nuevo.
  if (input.previousEndpoint) {
    await dal.inheritRules(hashEndpoint(input.previousEndpoint), endpointHash)
  }

  setResponseStatus(event, 201)
  // El hash vuelve al cliente para que pueda consultar y borrar su propio
  // registro sin volver a derivarlo.
  return { endpointHash }
})
