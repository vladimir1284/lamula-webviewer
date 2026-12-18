import type { PushPlatform, PushSubscriptionInput } from '#shared/contract'
import type { AlertsDal, PushDevice } from './alerts-types'
import type { PgLike } from './types'

interface DeviceRow {
  endpoint_hash: string
  endpoint: string
  p256dh: string
  auth: string
  platform: string
  locale: string | null
}

const toDevice = (row: DeviceRow): PushDevice => ({
  endpointHash: row.endpoint_hash,
  endpoint: row.endpoint,
  p256dh: row.p256dh,
  auth: row.auth,
  platform: row.platform as PushPlatform,
  locale: row.locale,
})

const SELECT_COLS = 'endpoint_hash, endpoint, p256dh, auth, platform, locale'

export class AlertsLiveDal implements AlertsDal {
  constructor(private readonly db: PgLike) {}

  async upsertDevice(
    endpointHash: string,
    input: PushSubscriptionInput,
    userAgent?: string | null,
  ): Promise<void> {
    const sql = `
      INSERT INTO viewer.push_devices (
        endpoint_hash, endpoint, p256dh, auth, platform, locale, user_agent
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (endpoint_hash) DO UPDATE SET
        endpoint = EXCLUDED.endpoint,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        platform = EXCLUDED.platform,
        locale = COALESCE(EXCLUDED.locale, viewer.push_devices.locale),
        user_agent = COALESCE(EXCLUDED.user_agent, viewer.push_devices.user_agent),
        fail_count = 0;
    `
    await this.db.query(sql, [
      endpointHash,
      input.endpoint,
      input.keys.p256dh,
      input.keys.auth,
      input.platform,
      input.locale ?? null,
      userAgent ?? null,
    ])
  }

  async removeDevice(endpointHash: string): Promise<void> {
    await this.db.query('DELETE FROM viewer.push_devices WHERE endpoint_hash = $1', [endpointHash])
  }

  async getDevice(endpointHash: string): Promise<PushDevice | null> {
    const rows = await this.db.query<DeviceRow>(
      `SELECT ${SELECT_COLS} FROM viewer.push_devices WHERE endpoint_hash = $1`,
      [endpointHash],
    )
    return rows[0] ? toDevice(rows[0]) : null
  }

  async listDevices(): Promise<PushDevice[]> {
    const rows = await this.db.query<DeviceRow>(
      `SELECT ${SELECT_COLS} FROM viewer.push_devices ORDER BY created_at`,
    )
    return rows.map(toDevice)
  }

  async markDeviceOk(endpointHash: string): Promise<void> {
    await this.db.query(
      'UPDATE viewer.push_devices SET last_ok_at = now(), fail_count = 0 WHERE endpoint_hash = $1',
      [endpointHash],
    )
  }

  async markDeviceFailed(endpointHash: string): Promise<void> {
    await this.db.query(
      'UPDATE viewer.push_devices SET fail_count = fail_count + 1 WHERE endpoint_hash = $1',
      [endpointHash],
    )
  }
}
