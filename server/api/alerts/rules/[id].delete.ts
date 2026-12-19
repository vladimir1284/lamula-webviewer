// DELETE /api/alerts/rules/:id — borra una regla del dispositivo que llama.
// El libro mayor (`viewer.alert_events`) se va con ella por ON DELETE CASCADE.
import { useAlertsDal } from '../../../dal/alerts'
import { requireDevice } from '../../../utils/push-identity'
import { parseRuleId } from '../../../utils/alert-rules'

export default defineEventHandler(async (event) => {
  const dal = useAlertsDal(event)
  const device = await requireDevice(event, dal)
  const id = parseRuleId(getRouterParam(event, 'id'))
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Identificador de regla inválido' })
  }

  const deleted = await dal.deleteRule(device.endpointHash, id)
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'La regla no existe' })
  }

  return { ok: true }
})
