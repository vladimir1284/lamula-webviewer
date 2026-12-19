// PUT /api/alerts/rules/:id — reemplaza una regla del dispositivo que llama.
//
// El dueño viaja en el WHERE del DAL, no solo el id: un dispositivo no puede
// editar la regla de otro aunque adivine el identificador.
import { zAlertRuleInput } from '#shared/contract'
import { useAlertsDal } from '../../../dal/alerts'
import { useDal } from '../../../dal'
import { parseBody } from '../../../dal/params'
import { requireDevice } from '../../../utils/push-identity'
import { isKnownSite, parseRuleId } from '../../../utils/alert-rules'

export default defineEventHandler(async (event) => {
  const dal = useAlertsDal(event)
  const device = await requireDevice(event, dal)
  const id = parseRuleId(getRouterParam(event, 'id'))
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Identificador de regla inválido' })
  }
  const input = await parseBody(event, zAlertRuleInput)

  if (!isKnownSite(input.siteId, await useDal(event).listRadars())) {
    throw createError({ statusCode: 422, statusMessage: `El radar ${input.siteId} no existe` })
  }

  const updated = await dal.updateRule(
    device.endpointHash,
    id,
    input,
    new Date().toISOString(),
  )
  if (!updated) {
    // 404 y no 403: decir «existe pero no es tuya» confirmaría la existencia
    // de un id ajeno.
    throw createError({ statusCode: 404, statusMessage: 'La regla no existe' })
  }

  return { ok: true }
})
