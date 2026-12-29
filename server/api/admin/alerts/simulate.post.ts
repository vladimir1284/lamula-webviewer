// POST /api/admin/alerts/simulate — una tormenta sintética contra una regla real.
import { zSimulationInput } from '#shared/contract'
import type { SimulationResult } from '#shared/contract'
import { simulate } from '../../../alerts/simulate'
import { alertPayload } from '../../../alerts/text'
import { useDal } from '../../../dal'
import { useAlertsDal, useAlertsFeed } from '../../../dal/alerts'
import { parseBody } from '../../../dal/params'
import { requireTesters, requireVapid, sendTest } from '../../../utils/alert-tests'

export default defineEventHandler(async (event): Promise<SimulationResult> => {
  const input = await parseBody(event, zSimulationInput)
  const vapid = requireVapid(event)
  const dal = useAlertsDal(event)

  const rule = (await dal.listAllRules()).find(r => r.id === input.ruleId)
  if (!rule) throw createError({ statusCode: 404, statusMessage: 'La regla no existe' })
  await requireTesters(dal, [rule.endpointHash])

  const outcome = await simulate(rule, input, {
    radars: await useDal(event).listRadars(),
    now: new Date(),
    latestCell: siteId => useAlertsFeed(event).latestCell(siteId),
  })
  if (!outcome.fired) return outcome

  const sent = await sendTest(
    dal,
    rule.endpointHash,
    'simulation',
    locale => alertPayload(outcome.hit, outcome.siteId, outcome.volTime, locale),
    vapid,
  )
  if (!sent) throw createError({ statusCode: 404, statusMessage: 'Dispositivo no registrado' })

  const { title, body, url } = sent.payload
  return { fired: true, title, body, url, result: sent.result }
})
