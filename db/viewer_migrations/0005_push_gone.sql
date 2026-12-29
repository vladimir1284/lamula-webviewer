-- 0005_push_gone.sql — decisión 64: un 404/410 del push service marca el
-- dispositivo como caducado en vez de borrarlo. Borrarlo arrastraba en cascada
-- sus reglas, y basta con tocar el permiso de notificaciones para provocarlo.
-- Al re-suscribirse, el cliente presenta su endpoint anterior y hereda las
-- reglas; lo que nadie reclame se purga (ver PUSH_GONE_RETENTION_DAYS).
--
-- Idempotente, con copia embebida en server/plugins/migrate-viewer.ts. Que las
-- dos coincidan lo comprueba tests/unit/viewer-migrations.spec.ts.

ALTER TABLE viewer.push_devices
  ADD COLUMN IF NOT EXISTS gone_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_push_devices_gone ON viewer.push_devices (gone_at);
