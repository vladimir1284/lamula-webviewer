// POST /api/admin/alerts/test — prueba de ENTREGA: texto libre a testers.
// No pasa por ninguna regla; para eso está `simulate.post.ts`.
import { zDeliveryTestInput } from '#shared/contract'
import type { TestResult } from '#shared/contract'
import { useAlertsDal } from '../../../dal/alerts'
import { parseBody } from '../../../dal/params'
import { requireTesters, requireVapid, sendTest } from '../../../utils/alert-tests'

export default defineEventHandler(async (event) => {
  const { endpointHashes, ...payload } = await parseBody(event, zDeliveryTestInput)
  const vapid = requireVapid(event)
  const dal = useAlertsDal(event)
  const hashes = [...new Set(endpointHashes)]
  await requireTesters(dal, hashes)

  const results: TestResult[] = []
  for (const hash of hashes) {
    const sent = await sendTest(dal, hash, 'delivery', payload, vapid)
    if (sent) results.push(sent.result)
  }
  return { sent: results.filter(r => r.ok).length, total: hashes.length, results }
})
