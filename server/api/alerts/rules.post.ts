// POST /api/alerts/rules — crea una regla para el dispositivo que llama.
import { zAlertRuleInput } from '#shared/contract'
import { useAlertsDal } from '../../dal/alerts'
import { useDal } from '../../dal'
import { parseBody } from '../../dal/params'
import { MAX_RULES_PER_DEVICE, requireDevice } from '../../utils/push-identity'
import { isKnownSite } from '../../utils/alert-rules'

export default defineEventHandler(async (event) => {
  const dal = useAlertsDal(event)
  const device = await requireDevice(event, dal)
  const input = await parseBody(event, zAlertRuleInput)

  if (!isKnownSite(input.siteId, await useDal(event).listRadars())) {
    throw createError({ statusCode: 422, statusMessage: `El radar ${input.siteId} no existe` })
  }

  const existing = await dal.listRulesByDevice(device.endpointHash)
  if (existing.length >= MAX_RULES_PER_DEVICE) {
    throw createError({
      statusCode: 409,
      statusMessage: `Máximo de ${MAX_RULES_PER_DEVICE} reglas por dispositivo`,
    })
  }

  const { id } = await dal.createRule(device.endpointHash, input)
  setResponseStatus(event, 201)
  return { id }
})
