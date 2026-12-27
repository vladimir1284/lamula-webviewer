// GET /api/alerts/rules — reglas del dispositivo que llama.
// La identidad va en la cabecera `x-push-endpoint` (ver push-identity.ts).
import { useAlertsDal } from '../../dal/alerts'
import { requireDevice } from '../../utils/push-identity'

export default defineEventHandler(async (event) => {
  const dal = useAlertsDal(event)
  const device = await requireDevice(event, dal)

  // Nunca se cachea: son datos de un dispositivo concreto detrás de una
  // cabecera, y un intermediario que los guardara se los serviría a otro.
  setResponseHeader(event, 'Cache-Control', 'no-store')

  return { rules: await dal.listRulesByDevice(device.endpointHash) }
})
