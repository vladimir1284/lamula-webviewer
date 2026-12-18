import type { PushSubscriptionInput } from '#shared/contract'
import type { AlertsDal, PushDevice } from './alerts-types'

/** Adaptador en memoria: modo fixture, desarrollo offline y tests. */
export class AlertsMemoryDal implements AlertsDal {
  private devices = new Map<string, PushDevice>()
  private ok = new Map<string, string>()
  private fails = new Map<string, number>()

  async upsertDevice(endpointHash: string, input: PushSubscriptionInput): Promise<void> {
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
  }

  async removeDevice(endpointHash: string): Promise<void> {
    this.devices.delete(endpointHash)
    this.ok.delete(endpointHash)
    this.fails.delete(endpointHash)
  }

  async getDevice(endpointHash: string): Promise<PushDevice | null> {
    return this.devices.get(endpointHash) ?? null
  }

  async listDevices(): Promise<PushDevice[]> {
    return [...this.devices.values()]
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

  /** Solo para tests: no es parte de `AlertsDal`. */
  failCount(endpointHash: string): number {
    return this.fails.get(endpointHash) ?? 0
  }

  /** Solo para tests. */
  lastOkAt(endpointHash: string): string | null {
    return this.ok.get(endpointHash) ?? null
  }
}
