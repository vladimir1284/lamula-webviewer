-- 0006_alert_testers.sql — decisión 64: avisos de prueba desde el panel.
-- Solo un dispositivo marcado como tester puede recibirlos.
--
-- Las pruebas NO van a `alert_events`: ahí gastarían el tope diario de la regla
-- y dejarían sujetos marcados como ya avisados.
--
-- Idempotente, con copia embebida en server/plugins/migrate-viewer.ts.

ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS is_tester BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS label TEXT;

CREATE TABLE IF NOT EXISTS viewer.alert_tests (
  id            BIGSERIAL PRIMARY KEY,
  -- En cascada: quien apaga los avisos se lleva también su historial.
  endpoint_hash TEXT NOT NULL REFERENCES viewer.push_devices(endpoint_hash) ON DELETE CASCADE,
  mode          TEXT NOT NULL CHECK (mode IN ('delivery','simulation')),
  title         TEXT NOT NULL,
  http_status   INTEGER,
  error         TEXT,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_alert_tests_sent ON viewer.alert_tests (sent_at DESC);
