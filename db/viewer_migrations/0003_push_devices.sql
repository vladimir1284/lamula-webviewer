-- 0003_push_devices.sql — decisión 64, fase A0: registro de dispositivos para
-- alertas push. Schema `viewer`, propiedad de este repo (decisión 39); las
-- tablas del pipeline siguen siendo solo SELECT, sin excepción.
--
-- Idempotente: lo aplica server/plugins/migrate-viewer.ts en cada arranque,
-- que lleva ESTE MISMO SQL embebido como string. Mantener los dos en sync a
-- mano — el contenedor solo empaqueta .output/, no lee .sql de disco.

CREATE TABLE IF NOT EXISTS viewer.push_devices (
  -- sha256(endpoint): el endpoint ya es único por (navegador, origen), así que
  -- es la identidad del suscriptor. Sin cuentas, igual que el feedback.
  endpoint_hash TEXT PRIMARY KEY,
  endpoint      TEXT NOT NULL,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  platform      TEXT NOT NULL DEFAULT 'web' CHECK (platform IN ('web','android')),
  locale        TEXT,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Última entrega aceptada por el push service. Un dispositivo que lleva
  -- semanas sin aceptar nada es candidato a purga.
  last_ok_at    TIMESTAMPTZ,
  -- Fallos consecutivos. Un 404/410 borra la fila directamente (la
  -- suscripción ya no existe); esto cuenta los fallos recuperables.
  fail_count    INTEGER NOT NULL DEFAULT 0
);
-- Sin `NULLS FIRST`: SQLite no lo acepta en la DEFINICIÓN de un índice y el
-- arnés de tests (tests/helpers/pg-sqlite.ts) aplica este mismo SQL. El
-- `ORDER BY last_ok_at NULLS FIRST` de una purga futura sigue siendo válido
-- en Postgres; el índice solo ordena, no decide dónde caen los NULL.
CREATE INDEX IF NOT EXISTS idx_push_devices_stale ON viewer.push_devices (last_ok_at);
