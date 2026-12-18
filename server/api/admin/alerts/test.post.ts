// POST /api/admin/alerts/test — dispara una notificación de prueba.
// Detrás de server/middleware/admin.ts (sesión HMAC). Es la herramienta de la
// puerta A0: probar la entrega sin esperar a que haya una tormenta.
import { z } from 'zod'
import { useAlertsDal } from '../../../dal/alerts'
import { parseBody } from '../../../dal/params'
import { resolveVapid, sendPushTo } from '../../../utils/push'

const zTestInput = z.object({
  /** Vacío = a todos los dispositivos registrados. */
  endpointHash: z.string().min(1).max(128).optional(),
  title: z.string().min(1).max(120).default('LAMULA — prueba'),
  body: z.string().min(1).max(300).default('Si ves esto, la entrega funciona.'),
  url: z.string().min(1).max(500).default('/'),
})

export default defineEventHandler(async (event) => {
  const input = await parseBody(event, zTestInput)
  const config = useRuntimeConfig(event)

  const vapid = resolveVapid(config)
  if (!vapid) {
    throw createError({
      statusCode: 503,
      statusMessage: 'VAPID no configurado (NUXT_VAPID_PUBLIC_KEY / NUXT_VAPID_PRIVATE_KEY)',
    })
  }

  const dal = useAlertsDal(event)
  const devices = input.endpointHash
    ? [await dal.getDevice(input.endpointHash)].filter(d => d !== null)
    : await dal.listDevices()

  if (devices.length === 0) {
    throw createError({ statusCode: 404, statusMessage: 'No hay dispositivos suscritos' })
  }

  const payload = { title: input.title, body: input.body, url: input.url, tag: 'test' }
  const results = []
  for (const device of devices) {
    results.push({
      endpointHash: device.endpointHash,
      ...(await sendPushTo(dal, device, payload, vapid)),
    })
  }

  return { sent: results.filter(r => r.ok).length, total: results.length, results }
})
