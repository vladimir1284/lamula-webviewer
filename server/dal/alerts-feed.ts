// Lectura de SOLO LECTURA del feed del pipeline para el evaluador de alertas.
//
// Vive aparte de `AlertsLiveDal` porque cruza la frontera del repo: `viewer.*`
// se escribe, `public.*` (radars/phenomena/lightning_buckets) JAMÁS — decisión
// 17, reforzada por permisos de rol. Por eso usa el cliente de LECTURA, no el
// de escritura.
import type { LightningBucketRow, Phenomenon, PhenomenonRow } from '#shared/contract'
import type { AlertsFeedDal, LatestCellDal, PhenomenonFeedRow } from './alerts-types'
import { toPhenomenon } from './mappers'
import type { PgLike } from './types'

const FEED_COLS = 'site_id, product_code, vol_time, kind, cell_id, lat, lon, '
  + 'azimuth_deg, range_km, attrs, created_at'

export class AlertsFeedLiveDal implements AlertsFeedDal, LatestCellDal {
  constructor(private readonly db: PgLike) {}

  async listPhenomenaSince(
    createdAfter: string | null,
    limit: number,
  ): Promise<PhenomenonFeedRow[]> {
    // `created_at > $1` y ORDER BY created_at: orden de INGESTA, que es lo que
    // evita saltarse un volumen entrado tarde con `vol_time` viejo. El índice
    // `idx_phenomena_created` existe justo para esto (el del viewer,
    // `idx_phenomena_lookup`, es (site_id, vol_time DESC) y no sirve aquí).
    //
    // Sin cursor (primer arranque) NO se devuelve todo el histórico: el
    // llamador siembra la marca con «ahora». Aun así se acota con LIMIT, para
    // que un cursor muy viejo no cargue 72 h de golpe en un solo tick.
    const rows = createdAfter === null
      ? []
      : await this.db.query<PhenomenonRow & { created_at: string }>(
          `SELECT ${FEED_COLS} FROM phenomena
            WHERE created_at > $1
            ORDER BY created_at
            LIMIT $2`,
          [createdAfter, limit],
        )

    return rows.map(row => ({
      ...(toPhenomenon(row) as Phenomenon),
      created_at: row.created_at,
    }))
  }

  async latestPhenomenonCreatedAt(): Promise<string | null> {
    // Semilla de la marca de agua en el primer arranque. Se toma de la BASE y
    // no del reloj del proceso: si los dos relojes difieren, sembrar con
    // `Date.now()` se saltaría filas (reloj adelantado) o repetiría (atrasado).
    const rows = await this.db.query<{ created_at: string }>(
      'SELECT created_at FROM phenomena ORDER BY created_at DESC LIMIT 1',
    )
    return rows[0]?.created_at ?? null
  }

  async listLightningSince(siteIds: string[], bucketStart: string): Promise<LightningBucketRow[]> {
    if (siteIds.length === 0) return []
    const marks = siteIds.map((_, i) => `$${i + 2}`).join(', ')
    return this.db.query<LightningBucketRow>(
      `SELECT site_id, bucket_start, bucket_s, strike_count, r2_key, size_bytes, source
         FROM lightning_buckets
        WHERE bucket_start >= $1 AND site_id IN (${marks})
          AND strike_count > 0 AND r2_key IS NOT NULL
        ORDER BY bucket_start DESC`,
      [bucketStart, ...siteIds],
    )
  }

  async latestCell(siteId: string): Promise<{ cellId: string | null, volTime: string } | null> {
    const rows = await this.db.query<{ cell_id: string | null, vol_time: string }>(
      `SELECT cell_id, vol_time FROM phenomena
        WHERE site_id = $1 AND kind = 'storm_cell'
        ORDER BY vol_time DESC
        LIMIT 1`,
      [siteId],
    )
    return rows[0] ? { cellId: rows[0].cell_id, volTime: rows[0].vol_time } : null
  }
}
