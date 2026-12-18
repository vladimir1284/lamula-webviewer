// DELETE /api/alerts/subscribe — baja del dispositivo. El endpoint es la
// identidad, así que no hace falta más credencial: quien lo conoce es quien
// lo acuñó.
import { zPushUnsubscribeInput } from '#shared/contract'
import { useAlertsDal } from '../../dal/alerts'
import { parseBody } from '../../dal/params'
import { hashEndpoint } from '../../utils/push'

export default defineEventHandler(async (event) => {
  const input = await parseBody(event, zPushUnsubscribeInput)
  await useAlertsDal(event).removeDevice(hashEndpoint(input.endpoint))
  return { ok: true }
})
