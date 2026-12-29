// GET /api/admin/alerts — estado del motor, dispositivos, reglas y entregas.
import type { AdminAlertsOverview, AdminRule, AlertRule, AlertTrigger } from '#shared/contract'
import { isHeartbeatStale, readHeartbeat } from '../../../alerts/heartbeat'
import { useAlertsDal } from '../../../dal/alerts'
import { resolveVapid } from '../../../utils/push'

const RECENT = 50

function toAdminRule(rule: AlertRule): AdminRule {
  const t = rule.triggers
  const on: [AlertTrigger, boolean][] = [
    ['tvs', t.tvs.enabled],
    ['meso', t.meso.enabled],
    ['cell_dbz', t.cellDbz.enabled],
    ['forecast_entry', t.forecastEntry.enabled],
    ['lightning', t.lightning.enabled],
    ['radar_down', t.radarDown.enabled],
  ]
  return {
    id: rule.id,
    endpointHash: rule.endpointHash,
    name: rule.name,
    enabled: rule.enabled,
    scope: rule.scope,
    siteId: rule.siteId ?? null,
    radiusKm: rule.radiusKm,
    triggers: on.filter(([, enabled]) => enabled).map(([trigger]) => trigger),
  }
}

export default defineEventHandler(async (event): Promise<AdminAlertsOverview> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const dal = useAlertsDal(event)
  const [beat, devices, rules, deliveries] = await Promise.all([
    readHeartbeat(dal),
    dal.listAdminDevices(),
    dal.listAllRules(),
    dal.listRecentDeliveries(RECENT),
  ])
  return {
    engine: {
      lastTickAt: beat?.at ?? null,
      stale: isHeartbeatStale(beat, new Date()),
      errors: beat?.report.errors ?? 0,
    },
    canSend: resolveVapid(useRuntimeConfig(event)) !== null,
    devices,
    rules: rules.map(toAdminRule),
    deliveries,
  }
})
