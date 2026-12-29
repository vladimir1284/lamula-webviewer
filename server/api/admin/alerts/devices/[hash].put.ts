// PUT /api/admin/alerts/devices/:hash — marca o desmarca un tester.
import { zTesterInput } from '#shared/contract'
import { useAlertsDal } from '../../../../dal/alerts'
import { parseBody } from '../../../../dal/params'

export default defineEventHandler(async (event) => {
  const input = await parseBody(event, zTesterInput)
  const hash = getRouterParam(event, 'hash') ?? ''
  if (!await useAlertsDal(event).setTester(hash, input.isTester, input.label || null)) {
    throw createError({ statusCode: 404, statusMessage: 'Dispositivo no registrado' })
  }
  return { ok: true }
})
