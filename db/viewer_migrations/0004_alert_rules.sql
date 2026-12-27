-- 0004_alert_rules.sql — decisión 64, fase A1: reglas, libro mayor de
-- deduplicación, entregas y marca de agua del evaluador.
--
-- Idempotente: lo aplica server/plugins/migrate-viewer.ts en cada arranque,
-- que lleva ESTE MISMO SQL embebido. Mantener los dos en sync a mano.
--
-- Nota de nombres: la columna del disparador se llama `trigger_key` y no
-- `trigger` porque TRIGGER es palabra reservada en Postgres y obligaría a
-- entrecomillarla en cada consulta.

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
-- El evaluador recorre las reglas HABILITADAS en cada tick: ese es el acceso
-- caliente, no el del dueño.
CREATE INDEX IF NOT EXISTS idx_alert_rules_active ON viewer.alert_rules (enabled, scope);
CREATE INDEX IF NOT EXISTS idx_alert_rules_device ON viewer.alert_rules (endpoint_hash);

-- Libro mayor: la deduplicación la hace la BASE, no memoria de proceso. Un
-- INSERT ... ON CONFLICT DO NOTHING que no inserta nada = ya se avisó de eso.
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
-- Intervalo mínimo y tope diario se consultan por (regla, disparador, sujeto)
-- ordenando por fired_at.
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

-- Marca de agua del evaluador, una fila por familia de datos. Vive en la base
-- y no en memoria para que un reinicio del contenedor no re-evalúe ni se salte
-- volúmenes. El valor es el `created_at` del feed (orden de INGESTA), no el
-- `vol_time`: un volumen que entra tarde con hora vieja se saltaría con una
-- marca por vol_time.
CREATE TABLE IF NOT EXISTS viewer.alert_cursor (
  name         TEXT PRIMARY KEY,
  cursor_value TEXT,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
