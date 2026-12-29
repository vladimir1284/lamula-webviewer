// Aplica el schema viewer.* al arrancar el server — no hay migration-runner
// en el repo, así que esto es todo lo que lo ejecuta. Dejó de ser solo de
// feedback al llegar las alertas push (decisión 64).
import { getPgClient } from '../dal/pg'

// Debe mantenerse sincronizado con db/viewer_migrations/*.sql (0001, 0002, …)
// El `CREATE SCHEMA` va APARTE del lote y condicionado a que el schema falte.
// Motivo: `CREATE SCHEMA IF NOT EXISTS` comprueba el privilegio CREATE sobre
// la BASE DE DATOS antes de mirar si hay algo que crear, así que con el schema
// ya presente lanza igualmente `permission denied for database`. Como el lote
// viaja en una sola llamada, esa primera sentencia abortaba TODO y ninguna
// tabla se creaba — el fallo era silencioso porque el plugin solo lo loguea.
// El rol del viewer no tiene CREATE sobre la base y no debe tenerlo: le basta
// CREATE sobre el schema `viewer`.
const CREATE_SCHEMA_SQL = 'CREATE SCHEMA IF NOT EXISTS viewer'

const MIGRATION_SQL = `

CREATE TABLE IF NOT EXISTS viewer.feedback_users (
  token_hash   TEXT PRIMARY KEY,
  role         TEXT NOT NULL CHECK (role IN
                 ('profesor','meteorologo','investigador','estudiante','aficionado','otro')),
  role_other   TEXT,
  display_name TEXT,
  email        TEXT,
  organization TEXT,
  country      TEXT,
  locale       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS viewer.feedback (
  id         BIGSERIAL PRIMARY KEY,
  token_hash TEXT NOT NULL REFERENCES viewer.feedback_users(token_hash) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('mejora','bug','dato','otro')),
  rating     SMALLINT CHECK (rating BETWEEN 1 AND 5),
  message    TEXT NOT NULL,
  context    JSONB NOT NULL DEFAULT '{}'::jsonb,
  status     TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN
                 ('nuevo','leido','respondido','cerrado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON viewer.feedback (token_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_triage ON viewer.feedback (status, created_at DESC);

CREATE TABLE IF NOT EXISTS viewer.feedback_replies (
  id          BIGSERIAL PRIMARY KEY,
  feedback_id BIGINT NOT NULL REFERENCES viewer.feedback(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  author      TEXT NOT NULL DEFAULT 'LAMULA',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_reply_feedback ON viewer.feedback_replies (feedback_id, created_at);

-- 0002_app.sql — decisión 50, bandeja compartida entre productos.
ALTER TABLE viewer.feedback
  ADD COLUMN IF NOT EXISTS app TEXT NOT NULL DEFAULT 'webviewer'
  CHECK (app IN ('webviewer','process'));
CREATE INDEX IF NOT EXISTS idx_feedback_app ON viewer.feedback (app, status, created_at DESC);

-- 0003_push_devices.sql — decisión 64, dispositivos suscritos a alertas push.
CREATE TABLE IF NOT EXISTS viewer.push_devices (
  endpoint_hash TEXT PRIMARY KEY,
  endpoint      TEXT NOT NULL,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  platform      TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web','android')),
  locale        TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_ok_at    TIMESTAMPTZ,
  fail_count    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_devices_stale ON viewer.push_devices (last_ok_at);

-- 0004_alert_rules.sql — decisión 64, reglas de alerta y libro mayor.
CREATE TABLE IF NOT EXISTS viewer.alert_rules (
  id             BIGSERIAL PRIMARY KEY,
  endpoint_hash  TEXT NOT NULL REFERENCES viewer.push_devices(endpoint_hash) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  enabled        BOOLEAN NOT NULL DEFAULT TRUE,
  scope          TEXT NOT NULL CHECK (scope IN ('point','site')),
  site_id        TEXT,
  lat            DOUBLE PRECISION,
  lon            DOUBLE PRECISION,
  radius_km      DOUBLE PRECISION NOT NULL DEFAULT 30,
  triggers       JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Horas de silencio en minutos del día y en la zona de la regla;
  -- from > to significa que el intervalo cruza la medianoche.
  quiet_from     SMALLINT,
  quiet_to       SMALLINT,
  quiet_tz       TEXT,
  min_interval_s INTEGER NOT NULL DEFAULT 1800,
  daily_cap      INTEGER NOT NULL DEFAULT 20,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alert_rules_active ON viewer.alert_rules (enabled, scope);
CREATE INDEX IF NOT EXISTS idx_alert_rules_device ON viewer.alert_rules (endpoint_hash);

CREATE TABLE IF NOT EXISTS viewer.alert_events (
  id          BIGSERIAL PRIMARY KEY,
  rule_id     BIGINT NOT NULL REFERENCES viewer.alert_rules(id) ON DELETE CASCADE,
  trigger_key TEXT NOT NULL,
  subject_key TEXT NOT NULL,
  vol_time    TEXT NOT NULL,
  fired_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (rule_id, trigger_key, subject_key, vol_time)
);
CREATE INDEX IF NOT EXISTS idx_alert_events_recent
  ON viewer.alert_events (rule_id, trigger_key, subject_key, fired_at DESC);
CREATE INDEX IF NOT EXISTS idx_alert_events_cap ON viewer.alert_events (rule_id, fired_at DESC);

CREATE TABLE IF NOT EXISTS viewer.alert_deliveries (
  id            BIGSERIAL PRIMARY KEY,
  event_id      BIGINT NOT NULL REFERENCES viewer.alert_events(id) ON DELETE CASCADE,
  endpoint_hash TEXT NOT NULL,
  http_status   INTEGER,
  error         TEXT,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alert_deliveries_event ON viewer.alert_deliveries (event_id);

CREATE TABLE IF NOT EXISTS viewer.alert_cursor (
  name         TEXT PRIMARY KEY,
  cursor_value TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 0005_push_gone.sql — decisión 64, dispositivo caducado sin perder sus reglas.
ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS gone_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_push_devices_gone ON viewer.push_devices (gone_at);

-- 0006_alert_testers.sql — decisión 64, avisos de prueba desde el panel.
ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS is_tester BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS label TEXT;

CREATE TABLE IF NOT EXISTS viewer.alert_tests (
  id            BIGSERIAL PRIMARY KEY,
  endpoint_hash TEXT NOT NULL REFERENCES viewer.push_devices(endpoint_hash) ON DELETE CASCADE,
  mode          TEXT NOT NULL CHECK (mode IN ('delivery','simulation')),
  title         TEXT NOT NULL,
  http_status   INTEGER,
  error         TEXT,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alert_tests_sent ON viewer.alert_tests (sent_at DESC);
`

async function runMigration() {
  const config = useRuntimeConfig()

  if (config.dalAdapter === 'fixture') {
    console.debug('[migrate-viewer] dalAdapter=fixture, se omite (sin Postgres real)')
    return
  }

  // Plano demo (jobs y casos): el feedback está apagado y la base puede ser de
  // solo lectura (casos); crear el schema `viewer` ahí sería escribir en ella.
  if (config.public.demoJob) {
    console.debug('[migrate-viewer] demoJob=true, se omite')
    return
  }

  const host = config.pgHost
  const database = config.pgDatabase

  if (!host || !database) {
    console.debug('[migrate-viewer] pgHost/pgDatabase no configurados, se omite')
    return
  }

  const port = Number(config.pgPort) || 5432
  const username = config.pgWriteUser || config.pgUser
  const password = config.pgWritePassword || config.pgPassword

  if (!username) {
    console.debug('[migrate-viewer] sin credenciales de escritura (pgWriteUser/pgUser), se omite')
    return
  }

  const client = getPgClient({ host, port, database, username, password })

  const [schema] = await client.query<{ present: boolean }>(
    `SELECT to_regnamespace('viewer') IS NOT NULL AS present`,
  )
  if (!schema?.present) await client.query(CREATE_SCHEMA_SQL)

  await client.query(MIGRATION_SQL)
  console.log('[migrate-viewer] esquema viewer.* aplicado')
}

export default defineNitroPlugin(() => {
  runMigration().catch((err) => {
    console.error('[migrate-viewer] fallo al aplicar esquema viewer.*:', err)
    // Este fallo no tumba el arranque a propósito (el viewer sirve radar sin
    // `viewer.*`), así que pasa desapercibido hasta que algo escribe y da un
    // 500. El caso más probable con diferencia es que al rol le falte el
    // privilegio de crear tablas, y la pista ahorra una sesión de depuración.
    if (String((err as { message?: string })?.message ?? '').includes('permission denied')) {
      console.error(
        '[migrate-viewer] parece falta de privilegios. Con un rol administrador:\n'
        + '  GRANT USAGE, CREATE ON SCHEMA viewer TO <rol del viewer>;',
      )
    }
  })
})
