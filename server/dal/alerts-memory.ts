import type {
  AdminDelivery,
  AdminDevice,
  AlertHit,
  AlertRule,
  AlertRuleInput,
  PushSubscriptionInput,
} from '#shared/contract'
import { zAlertTriggerConfig } from '#shared/contract'
import type { AlertsDal, PushDevice, TestRecord } from './alerts-types'

/** Adaptador en memoria: modo fixture, desarrollo offline y tests. */
interface EventRecord {
  id: string
  ruleId: string
  trigger: string
  subjectKey: string
  volTime: string
  firedAt: string
}

export class AlertsMemoryDal implements AlertsDal {
  private devices = new Map<string, PushDevice>()
  private ok = new Map<string, string>()
  private fails = new Map<string, number>()
  private gone = new Map<string, string>()
  private rules = new Map<string, AlertRule>()
  private events: EventRecord[] = []
  private deliveries: { eventId: string, endpointHash: string, httpStatus: number | null, error: string | null }[] = []
  private meta = new Map<string, { createdAt: string, userAgent: string | null }>()
  private testers = new Map<string, { isTester: boolean, label: string | null }>()
  private tests: TestRecord[] = []
  private cursors = new Map<string, string>()
  private cursorUpdatedAt = new Map<string, string>()
  private nextRuleId = 1
  private nextEventId = 1

  async upsertDevice(
    endpointHash: string,
    input: PushSubscriptionInput,
    userAgent?: string | null,
  ): Promise<void> {
    const known = this.meta.get(endpointHash)
    this.meta.set(endpointHash, {
      createdAt: known?.createdAt ?? new Date().toISOString(),
      userAgent: userAgent ?? known?.userAgent ?? null,
    })
    const previous = this.devices.get(endpointHash)
    this.devices.set(endpointHash, {
      endpointHash,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      platform: input.platform,
      // COALESCE del live: un alta sin locale no borra el que ya había.
      locale: input.locale ?? previous?.locale ?? null,
    })
    this.fails.set(endpointHash, 0)
    this.gone.delete(endpointHash)
  }

  async removeDevice(endpointHash: string): Promise<void> {
    this.devices.delete(endpointHash)
    this.ok.delete(endpointHash)
    this.fails.delete(endpointHash)
    this.gone.delete(endpointHash)
    this.meta.delete(endpointHash)
    this.testers.delete(endpointHash)
    // ON DELETE CASCADE del schema.
    this.tests = this.tests.filter(t => t.endpointHash !== endpointHash)
    for (const rule of await this.listRulesByDevice(endpointHash)) {
      await this.deleteRule(endpointHash, rule.id)
    }
  }

  async markDeviceGone(endpointHash: string, goneAt: string): Promise<void> {
    if (this.devices.has(endpointHash)) this.gone.set(endpointHash, goneAt)
  }

  async inheritRules(fromHash: string, toHash: string): Promise<number> {
    if (fromHash === toHash) return 0
    const moved = await this.listRulesByDevice(fromHash)
    for (const rule of moved) this.rules.set(rule.id, { ...rule, endpointHash: toHash })
    const tester = this.testers.get(fromHash)
    if (tester?.isTester) this.testers.set(toHash, tester)
    await this.removeDevice(fromHash)
    return moved.length
  }

  async purgeGoneDevices(goneBefore: string): Promise<number> {
    const stale = [...this.gone].filter(([, at]) => at < goneBefore).map(([hash]) => hash)
    for (const hash of stale) await this.removeDevice(hash)
    return stale.length
  }

  async getDevice(endpointHash: string): Promise<PushDevice | null> {
    return this.gone.has(endpointHash) ? null : this.devices.get(endpointHash) ?? null
  }

  async listDevices(): Promise<PushDevice[]> {
    return [...this.devices.values()].filter(d => !this.gone.has(d.endpointHash))
  }

  async markDeviceOk(endpointHash: string): Promise<void> {
    if (!this.devices.has(endpointHash)) return
    this.ok.set(endpointHash, new Date().toISOString())
    this.fails.set(endpointHash, 0)
  }

  async markDeviceFailed(endpointHash: string): Promise<void> {
    if (!this.devices.has(endpointHash)) return
    this.fails.set(endpointHash, (this.fails.get(endpointHash) ?? 0) + 1)
  }

  // --- Reglas ---

  async createRule(endpointHash: string, input: AlertRuleInput): Promise<{ id: string }> {
    const id = String(this.nextRuleId++)
    this.rules.set(id, this.toRule(id, endpointHash, input))
    return { id }
  }

  // La firma repite el `updatedAt` del live aunque aquí no se consulte:
  // omitirlo es legal en TypeScript (una implementación puede declarar menos
  // parámetros), pero convierte a esta clase en una trampa para quien la use
  // directamente en un test, que es justo su razón de existir.
  async updateRule(
    endpointHash: string,
    id: string,
    input: AlertRuleInput,
    updatedAt?: string,
  ): Promise<boolean> {
    // Igual que el live: el dueño va en la condición, no solo el id.
    const existing = this.rules.get(id)
    if (!existing || existing.endpointHash !== endpointHash) return false
    // `updatedAt` no viaja en `AlertRule` (el contrato no lo expone), así que
    // aquí solo se acepta el parámetro para igualar la firma del live.
    void updatedAt
    this.rules.set(id, this.toRule(id, endpointHash, input))
    return true
  }

  async deleteRule(endpointHash: string, id: string): Promise<boolean> {
    const existing = this.rules.get(id)
    if (!existing || existing.endpointHash !== endpointHash) return false
    this.rules.delete(id)
    // ON DELETE CASCADE del schema.
    this.events = this.events.filter(e => e.ruleId !== id)
    return true
  }

  async listRulesByDevice(endpointHash: string): Promise<AlertRule[]> {
    return [...this.rules.values()].filter(r => r.endpointHash === endpointHash)
  }

  async listEnabledRules(): Promise<AlertRule[]> {
    return [...this.rules.values()].filter(r =>
      r.enabled && this.devices.has(r.endpointHash) && !this.gone.has(r.endpointHash))
  }

  // --- Panel de administración ---

  async listAdminDevices(): Promise<AdminDevice[]> {
    return (await this.listDevices()).map(d => ({
      endpointHash: d.endpointHash,
      platform: d.platform,
      locale: d.locale,
      userAgent: this.meta.get(d.endpointHash)?.userAgent ?? null,
      createdAt: this.meta.get(d.endpointHash)!.createdAt,
      lastOkAt: this.ok.get(d.endpointHash) ?? null,
      failCount: this.fails.get(d.endpointHash) ?? 0,
      isTester: this.testers.get(d.endpointHash)?.isTester ?? false,
      label: this.testers.get(d.endpointHash)?.label ?? null,
    }))
  }

  async setTester(endpointHash: string, isTester: boolean, label: string | null): Promise<boolean> {
    if (!await this.getDevice(endpointHash)) return false
    this.testers.set(endpointHash, { isTester, label })
    return true
  }

  async listAllRules(): Promise<AlertRule[]> {
    return [...this.rules.values()].filter(r =>
      this.devices.has(r.endpointHash) && !this.gone.has(r.endpointHash))
  }

  async recordTest(test: TestRecord): Promise<void> {
    this.tests.push(test)
  }

  async countTestsSince(sinceIso: string): Promise<number> {
    return this.tests.filter(t => t.sentAt >= sinceIso).length
  }

  async listRecentDeliveries(limit: number): Promise<AdminDelivery[]> {
    const real = this.deliveries.flatMap((d, i): AdminDelivery[] => {
      const event = this.events.find(e => e.id === d.eventId)
      const rule = event && this.rules.get(event.ruleId)
      if (!event || !rule) return []
      return [{
        id: `rule-${i + 1}`,
        mode: 'rule',
        endpointHash: d.endpointHash,
        title: rule.name,
        httpStatus: d.httpStatus,
        error: d.error,
        sentAt: event.firedAt,
      }]
    })
    const tests = this.tests.map((t, i): AdminDelivery => ({ id: `${t.mode}-${i + 1}`, ...t }))
    return [...real, ...tests].sort((a, b) => b.sentAt.localeCompare(a.sentAt)).slice(0, limit)
  }

  private toRule(id: string, endpointHash: string, input: AlertRuleInput): AlertRule {
    return {
      id,
      endpointHash,
      name: input.name,
      enabled: input.enabled,
      scope: input.scope,
      siteId: input.siteId ?? null,
      lat: input.lat ?? null,
      lon: input.lon ?? null,
      radiusKm: input.radiusKm,
      // Mismo paso por el schema que hace el live al leer de JSONB: una regla
      // guardada con la forma de otra versión sale con los defaults puestos.
      triggers: zAlertTriggerConfig.parse(input.triggers ?? {}),
      quietHours: input.quietHours ?? null,
      minIntervalS: input.minIntervalS,
      dailyCap: input.dailyCap,
    }
  }

  // --- Libro mayor ---

  async claimEvent(
    ruleId: string,
    hit: AlertHit,
    firedAt: string,
  ): Promise<{ id: string } | null> {
    // El UNIQUE (rule_id, trigger_key, subject_key, vol_time) del schema.
    const duplicate = this.events.some(e =>
      e.ruleId === ruleId
      && e.trigger === hit.trigger
      && e.subjectKey === hit.subjectKey
      && e.volTime === hit.volTime,
    )
    if (duplicate) return null

    const id = String(this.nextEventId++)
    this.events.push({
      id,
      ruleId,
      trigger: hit.trigger,
      subjectKey: hit.subjectKey,
      volTime: hit.volTime,
      firedAt,
    })
    return { id }
  }

  async lastFiredAt(ruleId: string, trigger: string, subjectKey: string): Promise<string | null> {
    const times = this.events
      .filter(e => e.ruleId === ruleId && e.trigger === trigger && e.subjectKey === subjectKey)
      .map(e => e.firedAt)
      .sort()
    return times.at(-1) ?? null
  }

  async countEventsSince(ruleId: string, sinceIso: string): Promise<number> {
    return this.events.filter(e => e.ruleId === ruleId && e.firedAt >= sinceIso).length
  }

  async recordDelivery(
    eventId: string,
    endpointHash: string,
    result: { httpStatus: number | null, error: string | null },
  ): Promise<void> {
    this.deliveries.push({ eventId, endpointHash, ...result })
  }

  // --- Marca de agua ---

  async getCursor(name: string): Promise<string | null> {
    return this.cursors.get(name) ?? null
  }

  async setCursor(name: string, value: string, updatedAt?: string): Promise<void> {
    this.cursors.set(name, value)
    if (updatedAt) this.cursorUpdatedAt.set(name, updatedAt)
  }

  /** Solo para tests: cuándo se selló la marca. */
  cursorUpdated(name: string): string | null {
    return this.cursorUpdatedAt.get(name) ?? null
  }

  /** Solo para tests. */
  deliveryCount(): number {
    return this.deliveries.length
  }

  /** Solo para tests: no es parte de `AlertsDal`. */
  failCount(endpointHash: string): number {
    return this.fails.get(endpointHash) ?? 0
  }

  /** Solo para tests. */
  lastOkAt(endpointHash: string): string | null {
    return this.ok.get(endpointHash) ?? null
  }
}
