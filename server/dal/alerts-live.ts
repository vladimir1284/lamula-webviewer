// NINGUNA consulta de este fichero usa `now()` ni `EXTRACT(EPOCH …)`: son
// solo-Postgres y el arnés de paridad corre sobre SQLite. Peor aún, el
// `CURRENT_TIMESTAMP` de SQLite escribe `YYYY-MM-DD HH:MM:SS` y compararlo
// con un ISO que lleva `T` da un orden lexicográfico INCORRECTO. Regla: el
// reloj entra por parámetro, siempre como `toISOString()` (con `Z`), y nada
// de la lógica lee un DEFAULT generado por la base.
import type {
  AdminDelivery,
  AdminDevice,
  AlertHit,
  AlertRule,
  AlertRuleInput,
  AlertTriggerConfig,
  PushPlatform,
  PushSubscriptionInput,
} from '#shared/contract'
import { zAlertTriggerConfig } from '#shared/contract'
import type { AlertsDal, PushDevice, TestRecord } from './alerts-types'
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

interface RuleRow {
  id: string | number
  endpoint_hash: string
  name: string
  enabled: boolean | number
  scope: string
  site_id: string | null
  lat: number | null
  lon: number | null
  radius_km: number
  triggers: string | Record<string, unknown>
  quiet_from: number | null
  quiet_to: number | null
  quiet_tz: string | null
  min_interval_s: number
  daily_cap: number
}

const RULE_COLS = 'id, endpoint_hash, name, enabled, scope, site_id, lat, lon, radius_km, '
  + 'triggers, quiet_from, quiet_to, quiet_tz, min_interval_s, daily_cap'

/**
 * `triggers` llega como objeto en Postgres (JSONB) y como texto en el arnés de
 * tests (SQLite), y en ambos casos puede traer la forma de una versión
 * anterior. Se parsea con el schema, que rellena los defaults — una regla con
 * `{}` guardado sigue siendo válida y usa los umbrales provisionales.
 */
function parseTriggers(raw: RuleRow['triggers']): AlertTriggerConfig {
  const value = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw ?? {})
  return zAlertTriggerConfig.parse(value)
}

function toRule(row: RuleRow): AlertRule {
  return {
    id: String(row.id),
    endpointHash: row.endpoint_hash,
    name: row.name,
    enabled: Boolean(row.enabled),
    scope: row.scope as AlertRule['scope'],
    siteId: row.site_id,
    lat: row.lat,
    lon: row.lon,
    radiusKm: row.radius_km,
    triggers: parseTriggers(row.triggers),
    quietHours: row.quiet_from === null || row.quiet_to === null
      ? null
      : { fromMinute: row.quiet_from, toMinute: row.quiet_to, tz: row.quiet_tz ?? 'UTC' },
    minIntervalS: row.min_interval_s,
    dailyCap: row.daily_cap,
  }
}

/** Los 13 valores de una regla, en el orden de las columnas de INSERT/UPDATE. */
function ruleParams(input: AlertRuleInput): unknown[] {
  return [
    input.name,
    input.enabled,
    input.scope,
    input.siteId ?? null,
    input.lat ?? null,
    input.lon ?? null,
    input.radiusKm,
    JSON.stringify(input.triggers),
    input.quietHours?.fromMinute ?? null,
    input.quietHours?.toMinute ?? null,
    input.quietHours?.tz ?? null,
    input.minIntervalS,
    input.dailyCap,
  ]
}


/** postgres.js devuelve un Date para TIMESTAMPTZ; el arnés de SQLite, texto. */
const toIso = (value: string | Date): string => new Date(value).toISOString()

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
        fail_count = 0,
        gone_at = NULL;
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

  async markDeviceGone(endpointHash: string, goneAt: string): Promise<void> {
    await this.db.query(
      'UPDATE viewer.push_devices SET gone_at = $2 WHERE endpoint_hash = $1',
      [endpointHash, goneAt],
    )
  }

  async inheritRules(fromHash: string, toHash: string): Promise<number> {
    if (fromHash === toHash) return 0
    const moved = await this.db.query<{ id: string | number }>(
      'UPDATE viewer.alert_rules SET endpoint_hash = $2 WHERE endpoint_hash = $1 RETURNING id',
      [fromHash, toHash],
    )
    await this.db.query(
      `UPDATE viewer.push_devices SET
         is_tester = (SELECT is_tester FROM viewer.push_devices WHERE endpoint_hash = $1),
         label = (SELECT label FROM viewer.push_devices WHERE endpoint_hash = $1)
       WHERE endpoint_hash = $2 AND EXISTS (
         SELECT 1 FROM viewer.push_devices WHERE endpoint_hash = $1 AND is_tester
       )`,
      [fromHash, toHash],
    )
    // Después de mover, nunca antes: el borrado arrastra en cascada.
    await this.removeDevice(fromHash)
    return moved.length
  }

  async purgeGoneDevices(goneBefore: string): Promise<number> {
    const rows = await this.db.query<{ endpoint_hash: string }>(
      'DELETE FROM viewer.push_devices WHERE gone_at < $1 RETURNING endpoint_hash',
      [goneBefore],
    )
    return rows.length
  }

  async getDevice(endpointHash: string): Promise<PushDevice | null> {
    const rows = await this.db.query<DeviceRow>(
      `SELECT ${SELECT_COLS} FROM viewer.push_devices WHERE endpoint_hash = $1 AND gone_at IS NULL`,
      [endpointHash],
    )
    return rows[0] ? toDevice(rows[0]) : null
  }

  async listDevices(): Promise<PushDevice[]> {
    const rows = await this.db.query<DeviceRow>(
      `SELECT ${SELECT_COLS} FROM viewer.push_devices WHERE gone_at IS NULL ORDER BY created_at`,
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
  // --- Reglas ---

  async createRule(endpointHash: string, input: AlertRuleInput): Promise<{ id: string }> {
    const rows = await this.db.query<{ id: string | number }>(
      `INSERT INTO viewer.alert_rules (
         endpoint_hash, name, enabled, scope, site_id, lat, lon, radius_km,
         triggers, quiet_from, quiet_to, quiet_tz, min_interval_s, daily_cap
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [endpointHash, ...ruleParams(input)],
    )
    return { id: String(rows[0]!.id) }
  }

  async updateRule(
    endpointHash: string,
    id: string,
    input: AlertRuleInput,
    updatedAt: string,
  ): Promise<boolean> {
    // El `endpoint_hash` va en el WHERE, no solo el id: un dispositivo no puede
    // editar la regla de otro aunque adivine el id.
    const rows = await this.db.query<{ id: string | number }>(
      `UPDATE viewer.alert_rules SET
         name = $3, enabled = $4, scope = $5, site_id = $6, lat = $7, lon = $8,
         radius_km = $9, triggers = $10, quiet_from = $11, quiet_to = $12,
         quiet_tz = $13, min_interval_s = $14, daily_cap = $15, updated_at = $16
       WHERE id = $1 AND endpoint_hash = $2
       RETURNING id`,
      [id, endpointHash, ...ruleParams(input), updatedAt],
    )
    return rows.length > 0
  }

  async deleteRule(endpointHash: string, id: string): Promise<boolean> {
    const rows = await this.db.query<{ id: string | number }>(
      'DELETE FROM viewer.alert_rules WHERE id = $1 AND endpoint_hash = $2 RETURNING id',
      [id, endpointHash],
    )
    return rows.length > 0
  }

  async listRulesByDevice(endpointHash: string): Promise<AlertRule[]> {
    const rows = await this.db.query<RuleRow>(
      `SELECT ${RULE_COLS} FROM viewer.alert_rules WHERE endpoint_hash = $1 ORDER BY id`,
      [endpointHash],
    )
    return rows.map(toRule)
  }

  async listEnabledRules(): Promise<AlertRule[]> {
    const rows = await this.db.query<RuleRow>(
      `SELECT ${RULE_COLS} FROM viewer.alert_rules
        WHERE enabled AND endpoint_hash IN (
          SELECT endpoint_hash FROM viewer.push_devices WHERE gone_at IS NULL
        )
        ORDER BY id`,
    )
    return rows.map(toRule)
  }

  // --- Panel de administración ---

  async listAdminDevices(): Promise<AdminDevice[]> {
    const rows = await this.db.query<{
      endpoint_hash: string
      platform: string
      locale: string | null
      user_agent: string | null
      created_at: string | Date
      last_ok_at: string | Date | null
      fail_count: number
      is_tester: boolean | number
      label: string | null
    }>(
      `SELECT endpoint_hash, platform, locale, user_agent, created_at, last_ok_at,
              fail_count, is_tester, label
         FROM viewer.push_devices WHERE gone_at IS NULL ORDER BY created_at`,
    )
    return rows.map(row => ({
      endpointHash: row.endpoint_hash,
      platform: row.platform as PushPlatform,
      locale: row.locale,
      userAgent: row.user_agent,
      createdAt: toIso(row.created_at),
      lastOkAt: row.last_ok_at === null ? null : toIso(row.last_ok_at),
      failCount: row.fail_count,
      isTester: Boolean(row.is_tester),
      label: row.label,
    }))
  }

  async setTester(endpointHash: string, isTester: boolean, label: string | null): Promise<boolean> {
    const rows = await this.db.query<{ endpoint_hash: string }>(
      `UPDATE viewer.push_devices SET is_tester = $2, label = $3
        WHERE endpoint_hash = $1 AND gone_at IS NULL RETURNING endpoint_hash`,
      [endpointHash, isTester, label],
    )
    return rows.length > 0
  }

  async listAllRules(): Promise<AlertRule[]> {
    const rows = await this.db.query<RuleRow>(
      `SELECT ${RULE_COLS} FROM viewer.alert_rules
        WHERE endpoint_hash IN (
          SELECT endpoint_hash FROM viewer.push_devices WHERE gone_at IS NULL
        )
        ORDER BY id`,
    )
    return rows.map(toRule)
  }

  async recordTest(test: TestRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO viewer.alert_tests (endpoint_hash, mode, title, http_status, error, sent_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [test.endpointHash, test.mode, test.title, test.httpStatus, test.error, test.sentAt],
    )
  }

  async countTestsSince(sinceIso: string): Promise<number> {
    const rows = await this.db.query<{ n: number | string }>(
      'SELECT COUNT(*) AS n FROM viewer.alert_tests WHERE sent_at >= $1',
      [sinceIso],
    )
    return Number(rows[0]?.n ?? 0)
  }

  async listRecentDeliveries(limit: number): Promise<AdminDelivery[]> {
    interface Row {
      id: string | number
      mode: AdminDelivery['mode']
      endpoint_hash: string
      title: string
      http_status: number | null
      error: string | null
      sent_at: string | Date
    }
    // Dos consultas y no un UNION: cada una usa su índice y su propio LIMIT.
    const [real, tests] = await Promise.all([
      this.db.query<Row>(
        `SELECT d.id, 'rule' AS mode, d.endpoint_hash, r.name AS title,
                d.http_status, d.error, e.fired_at AS sent_at
           FROM viewer.alert_events e
           JOIN viewer.alert_deliveries d ON d.event_id = e.id
           JOIN viewer.alert_rules r ON r.id = e.rule_id
          ORDER BY e.id DESC LIMIT $1`,
        [limit],
      ),
      this.db.query<Row>(
        `SELECT id, mode, endpoint_hash, title, http_status, error, sent_at
           FROM viewer.alert_tests ORDER BY sent_at DESC LIMIT $1`,
        [limit],
      ),
    ])
    return [...real, ...tests]
      .map(row => ({
        id: `${row.mode}-${row.id}`,
        mode: row.mode,
        endpointHash: row.endpoint_hash,
        title: row.title,
        httpStatus: row.http_status,
        error: row.error,
        sentAt: toIso(row.sent_at),
      }))
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
      .slice(0, limit)
  }

  // --- Libro mayor ---

  async claimEvent(
    ruleId: string,
    hit: AlertHit,
    firedAt: string,
  ): Promise<{ id: string } | null> {
    const rows = await this.db.query<{ id: string | number }>(
      `INSERT INTO viewer.alert_events
         (rule_id, trigger_key, subject_key, vol_time, payload, fired_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (rule_id, trigger_key, subject_key, vol_time) DO NOTHING
       RETURNING id`,
      [ruleId, hit.trigger, hit.subjectKey, hit.volTime, JSON.stringify(hit.facts), firedAt],
    )
    return rows[0] ? { id: String(rows[0].id) } : null
  }

  async lastFiredAt(ruleId: string, trigger: string, subjectKey: string): Promise<string | null> {
    const rows = await this.db.query<{ last: string | null }>(
      `SELECT MAX(fired_at) AS last FROM viewer.alert_events
        WHERE rule_id = $1 AND trigger_key = $2 AND subject_key = $3`,
      [ruleId, trigger, subjectKey],
    )
    const last = rows[0]?.last ?? null
    // Postgres devuelve un Date para TIMESTAMPTZ; SQLite, el texto tal cual.
    return last === null ? null : new Date(last).toISOString()
  }

  async countEventsSince(ruleId: string, sinceIso: string): Promise<number> {
    const rows = await this.db.query<{ n: number | string }>(
      'SELECT COUNT(*) AS n FROM viewer.alert_events WHERE rule_id = $1 AND fired_at >= $2',
      [ruleId, sinceIso],
    )
    return Number(rows[0]?.n ?? 0)
  }

  async recordDelivery(
    eventId: string,
    endpointHash: string,
    result: { httpStatus: number | null, error: string | null },
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO viewer.alert_deliveries (event_id, endpoint_hash, http_status, error)
       VALUES ($1, $2, $3, $4)`,
      [eventId, endpointHash, result.httpStatus, result.error],
    )
  }

  // --- Marca de agua ---

  async getCursor(name: string): Promise<string | null> {
    const rows = await this.db.query<{ cursor_value: string | null }>(
      'SELECT cursor_value FROM viewer.alert_cursor WHERE name = $1',
      [name],
    )
    return rows[0]?.cursor_value ?? null
  }

  async setCursor(name: string, value: string, updatedAt: string): Promise<void> {
    await this.db.query(
      `INSERT INTO viewer.alert_cursor (name, cursor_value, updated_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET
         cursor_value = EXCLUDED.cursor_value,
         updated_at = EXCLUDED.updated_at`,
      [name, value, updatedAt],
    )
  }
}
