// El tick del evaluador, entero y sin Postgres: el DAL en memoria, el feed
// falso, el reloj y el emisor inyectados. Lo que se prueba aquí es la
// COMPUERTA y el orden, no los disparadores (eso es alert-triggers.spec.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AlertsMemoryDal } from '../../server/dal/alerts-memory'
import type { AlertsFeedDal, PhenomenonFeedRow, PushDevice } from '../../server/dal/alerts-types'
import type { EngineDeps, SendResult } from '../../server/alerts/engine'
import { PHENOMENA_CURSOR, runTick } from '../../server/alerts/engine'
import type { AlertRuleInput, LightningBucketRow, LightningStrike, Phenomenon, Radar } from '../../shared/contract'

const VOL = '2026-07-11T03:08:18'
const NOW = new Date('2026-07-11T03:09:00Z')
const CENTER = { lat: 25, lon: -80 }

const device = (over: Partial<PushDevice> = {}): PushDevice => ({
  endpointHash: 'h1',
  endpoint: 'https://push.example/h1',
  p256dh: 'p',
  auth: 'a',
  platform: 'web',
  locale: 'es',
  ...over,
})

const radar = (over: Partial<Radar> = {}): Radar => ({
  site_id: 'BYX',
  icao: 'KBYX',
  lat: CENTER.lat,
  lon: CENTER.lon,
  height_m: 10,
  proj4: '+proj=aeqd +lat_0=25 +lon_0=-80 +datum=WGS84 +units=m +no_defs',
  last_seen_at: VOL,
  ...over,
})

const cellRow = (over: Partial<PhenomenonFeedRow> = {}, attrs: Record<string, unknown> = {}): PhenomenonFeedRow => ({
  site_id: 'BYX',
  product_code: 58,
  vol_time: VOL,
  kind: 'storm_cell',
  cell_id: 'A0',
  lat: CENTER.lat,
  lon: CENTER.lon,
  azimuth_deg: null,
  range_km: null,
  attrs: { dbz_max: 60, ...attrs },
  created_at: '2026-07-11T03:08:30',
  ...over,
})

const ruleInput = (over: Partial<AlertRuleInput> = {}): AlertRuleInput => ({
  name: 'Finca',
  enabled: true,
  scope: 'point',
  siteId: 'BYX',
  lat: CENTER.lat,
  lon: CENTER.lon,
  radiusKm: 30,
  quietHours: null,
  minIntervalS: 1800,
  dailyCap: 20,
  triggers: {
    tvs: { enabled: false, ignoreQuiet: true },
    meso: { enabled: false, minRank: 5 },
    cellDbz: { enabled: true, minDbz: 55 },
    forecastEntry: { enabled: false, minDbz: 50 },
    lightning: { enabled: false, minStrikes: 1 },
    radarDown: { enabled: false, minMinutes: 30 },
  },
  ...over,
} as AlertRuleInput)

class FakeFeed implements AlertsFeedDal {
  rows: PhenomenonFeedRow[] = []
  latest: string | null = '2026-07-11T03:08:30'
  calls: Array<string | null> = []

  async listPhenomenaSince(createdAfter: string | null, limit: number): Promise<PhenomenonFeedRow[]> {
    this.calls.push(createdAfter)
    if (createdAfter === null) return []
    return this.rows.filter(r => r.created_at > createdAfter).slice(0, limit)
  }

  async latestPhenomenonCreatedAt(): Promise<string | null> {
    return this.latest
  }

  buckets: LightningBucketRow[] = []
  async listLightningSince(siteIds: string[], since: string): Promise<LightningBucketRow[]> {
    return this.buckets.filter(b => siteIds.includes(b.site_id) && b.bucket_start >= since)
      .sort((a, b) => b.bucket_start.localeCompare(a.bucket_start))
  }
}

interface Harness {
  dal: AlertsMemoryDal
  feed: FakeFeed
  sent: Array<{ title: string, body: string, url: string, tag: string }>
  deps: EngineDeps
  now: Date
}

function harness(over: Partial<EngineDeps> = {}, sendResult: SendResult = { ok: true, statusCode: 201, error: null, gone: false }): Harness {
  const dal = new AlertsMemoryDal()
  const feed = new FakeFeed()
  const sent: Harness['sent'] = []
  const h: Harness = {
    dal,
    feed,
    sent,
    now: NOW,
    deps: {
      dal,
      feed,
      listRadars: async () => [radar()],
      loadStrikes: async () => [],
      send: async (_d, payload) => {
        sent.push(payload)
        return sendResult
      },
      now: () => h.now,
      // Proyector trivial alrededor del centro: no se prueba proj4 aquí.
      projector: () => (xM, yM) => [CENTER.lon + xM / 100000, CENTER.lat + yM / 111200],
      ...over,
    },
  }
  return h
}

async function withRule(h: Harness, over: Partial<AlertRuleInput> = {}): Promise<string> {
  await h.dal.upsertDevice('h1', {
    endpoint: device().endpoint,
    keys: { p256dh: 'p', auth: 'a' },
    platform: 'web',
    locale: 'es',
  })
  const { id } = await h.dal.createRule('h1', ruleInput(over))
  return id
}

describe('runTick — siembra de la marca de agua', () => {
  it('el primer tick no evalúa nada: solo siembra', async () => {
    const h = harness()
    await withRule(h)
    h.feed.rows = [cellRow()]

    const report = await runTick(h.deps)

    expect(report.seeded).toBe(true)
    expect(report.notified).toBe(0)
    expect(h.sent).toHaveLength(0)
    // Sin esto, el estreno serían todas las celdas de las últimas 72 h.
    expect(await h.dal.getCursor(PHENOMENA_CURSOR)).toBe('2026-07-11T03:08:30')
  })

  it('la semilla sale de la BASE, no del reloj del proceso', async () => {
    const h = harness()
    h.feed.latest = '2026-07-11T02:00:00'
    await runTick(h.deps)
    expect(await h.dal.getCursor(PHENOMENA_CURSOR)).toBe('2026-07-11T02:00:00')
  })

  it('con el feed vacío no inventa una marca', async () => {
    const h = harness()
    h.feed.latest = null
    const report = await runTick(h.deps)
    expect(report.seeded).toBe(true)
    expect(await h.dal.getCursor(PHENOMENA_CURSOR)).toBeNull()
  })
})

describe('runTick — envío y deduplicación', () => {
  let h: Harness
  let ruleId: string

  beforeEach(async () => {
    h = harness()
    ruleId = await withRule(h)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]
  })

  it('notifica una celda que cruza el umbral', async () => {
    const report = await runTick(h.deps)

    expect(report.notified).toBe(1)
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]!.title).toContain('BYX')
    expect(h.sent[0]!.body).toContain('60')
    expect(h.sent[0]!.url).toBe('/BYX/153/20260711T030818?layers=cells&panel=cells&cell=A0')
    expect(h.sent[0]!.tag).toBe('cell_dbz:BYX:A0')
  })

  it('un dispositivo en inglés recibe el enlace en su idioma', async () => {
    await h.dal.upsertDevice('h1', {
      endpoint: device().endpoint,
      keys: { p256dh: 'p', auth: 'a' },
      platform: 'web',
      locale: 'en-US',
    })
    await runTick(h.deps)
    expect(h.sent[0]!.url).toMatch(/^\/en\/BYX\//)
  })

  it('dos ticks sobre el mismo volumen envían UNA notificación', async () => {
    // Con el intervalo mínimo por defecto, la compuerta cortaría ANTES del
    // claim y este test probaría otra cosa. Se pone a 0 para que la defensa
    // bajo prueba sea la UNIQUE de la base.
    await h.dal.updateRule('h1', ruleId, ruleInput({ minIntervalS: 0 }), NOW.toISOString())
    await runTick(h.deps)
    // El cursor ya avanzó, así que el segundo tick no vuelve a ver la fila;
    // se retrocede a mano para probar la deduplicación de la BASE y no la del
    // cursor, que son dos defensas distintas.
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())

    const second = await runTick(h.deps)

    expect(second.skipped.duplicate).toBe(1)
    expect(h.sent).toHaveLength(1)
  })

  it('la marca de agua avanza al created_at máximo', async () => {
    h.feed.rows = [
      cellRow({ created_at: '2026-07-11T03:08:30' }),
      cellRow({ cell_id: 'A1', created_at: '2026-07-11T03:08:45' }),
    ]
    await runTick(h.deps)
    expect(await h.dal.getCursor(PHENOMENA_CURSOR)).toBe('2026-07-11T03:08:45')
  })

  it('la marca avanza aunque no haya ninguna regla', async () => {
    const empty = harness()
    await empty.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    empty.feed.rows = [cellRow()]

    await runTick(empty.deps)

    // Si no avanzara, crear la primera regla dispararía con todo lo acumulado.
    expect(await empty.dal.getCursor(PHENOMENA_CURSOR)).toBe('2026-07-11T03:08:30')
  })

  it('registra la entrega', async () => {
    await runTick(h.deps)
    expect(h.dal.deliveryCount()).toBe(1)
  })
})

describe('runTick — compuerta', () => {
  const prime = async (over: Partial<AlertRuleInput> = {}): Promise<Harness> => {
    const h = harness()
    await withRule(h, over)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]
    return h
  }

  it('en horas de silencio no envía ni reclama el evento', async () => {
    // 03:09 UTC cae dentro de 22:00→07:00.
    const h = await prime({ quietHours: { fromMinute: 22 * 60, toMinute: 7 * 60, tz: 'UTC' } })

    const report = await runTick(h.deps)

    expect(report.skipped.quiet).toBe(1)
    expect(h.sent).toHaveLength(0)
    // Clave: NO se reclamó. Si se hubiera reclamado, al levantarse el silencio
    // el sujeto quedaría marcado como avisado y la tormenta pasaría muda.
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.now = new Date('2026-07-11T12:00:00Z')
    const after = await runTick(h.deps)
    expect(after.notified).toBe(1)
  })

  it('el tornado se salta el silencio salvo que la regla diga lo contrario', async () => {
    const run = async (ignoreQuiet: boolean) => {
      const h = await prime({
        quietHours: { fromMinute: 22 * 60, toMinute: 7 * 60, tz: 'UTC' },
        triggers: { ...ruleInput().triggers, tvs: { enabled: true, ignoreQuiet }, meso: { enabled: true, minRank: 5 } },
      })
      h.feed.rows = [
        cellRow(),
        cellRow({ kind: 'meso', cell_id: '7', attrs: { tvs: true, strength_rank: 9 } }),
        cellRow({ kind: 'meso', cell_id: '8', attrs: { strength_rank: 9 } }),
      ]
      return { report: await runTick(h.deps), sent: h.sent }
    }

    const wakes = await run(true)
    expect(wakes.sent.map(x => x.title)).toEqual(['Firma de tornado — BYX'])
    expect(wakes.report.skipped.quiet).toBe(2)

    const silent = await run(false)
    expect(silent.sent).toHaveLength(0)
    expect(silent.report.skipped.quiet).toBe(3)
  })

  it('el intervalo mínimo corta un segundo aviso del mismo sujeto', async () => {
    const h = await prime({ minIntervalS: 1800 })
    await runTick(h.deps)

    // Otro volumen del mismo sujeto, 5 minutos después.
    h.feed.rows = [cellRow({ vol_time: '2026-07-11T03:13:18', created_at: '2026-07-11T03:13:30' })]
    h.now = new Date('2026-07-11T03:14:00Z')

    const second = await runTick(h.deps)

    expect(second.skipped.interval).toBe(1)
    expect(h.sent).toHaveLength(1)
  })

  it('pasado el intervalo mínimo vuelve a avisar', async () => {
    const h = await prime({ minIntervalS: 600 })
    await runTick(h.deps)

    h.feed.rows = [cellRow({ vol_time: '2026-07-11T03:30:18', created_at: '2026-07-11T03:30:30' })]
    h.now = new Date('2026-07-11T03:31:00Z')

    const second = await runTick(h.deps)

    expect(second.notified).toBe(1)
    expect(h.sent).toHaveLength(2)
  })

  it('el tope diario corta', async () => {
    const h = await prime({ dailyCap: 1, minIntervalS: 0 })
    await runTick(h.deps)

    h.feed.rows = [cellRow({ cell_id: 'A9', vol_time: '2026-07-11T03:13:18', created_at: '2026-07-11T03:13:30' })]
    h.now = new Date('2026-07-11T03:14:00Z')

    const second = await runTick(h.deps)

    expect(second.skipped.cap).toBe(1)
    expect(h.sent).toHaveLength(1)
  })

  it('una regla deshabilitada no se evalúa', async () => {
    const h = harness()
    await h.dal.upsertDevice('h1', {
      endpoint: device().endpoint,
      keys: { p256dh: 'p', auth: 'a' },
      platform: 'web',
      locale: 'es',
    })
    await h.dal.createRule('h1', ruleInput({ enabled: false }))
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]

    const report = await runTick(h.deps)

    expect(report.notified).toBe(0)
    expect(h.sent).toHaveLength(0)
  })
})

describe('runTick — robustez', () => {
  it('un fallo de envío cuenta como error pero no tumba el tick', async () => {
    const h = harness({}, { ok: false, statusCode: 500, error: 'boom', gone: false })
    await withRule(h)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]

    const report = await runTick(h.deps)

    expect(report.errors).toBe(1)
    expect(report.notified).toBe(0)
    // El cursor avanza igual: si un envío roto bloqueara la marca, el
    // siguiente tick re-evaluaría lo mismo para siempre.
    expect(await h.dal.getCursor(PHENOMENA_CURSOR)).toBe('2026-07-11T03:08:30')
  })

  it('si listRadars falla, el tick sigue y lo cuenta', async () => {
    const h = harness({ listRadars: async () => { throw new Error('sin radares') } })
    await withRule(h)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]

    const report = await runTick(h.deps)

    expect(report.errors).toBeGreaterThanOrEqual(1)
    // Sin proyector, cell_dbz sigue funcionando: no necesita geometría AEQD.
    expect(report.notified).toBe(1)
  })

  it('runTick nunca lanza aunque el DAL de reglas falle', async () => {
    const h = harness()
    // `{...dal}` NO copia los métodos del prototipo de una clase: hay que
    // delegar en la instancia real y pisar solo el método que debe fallar.
    h.deps.dal = Object.create(h.dal, {
      listEnabledRules: { value: async () => { throw new Error('base caída') } },
    }) as typeof h.dal

    await expect(runTick(h.deps)).resolves.toBeDefined()
  })
})

describe('runTick — rayos', () => {
  const bucket = (start: string, over: Partial<LightningBucketRow> = {}): LightningBucketRow => ({
    site_id: 'BYX', bucket_start: start, bucket_s: 300, strike_count: 3, r2_key: `BYX/${start}.json`,
    size_bytes: 10, source: 'glm', ...over,
  })
  const near = async (): Promise<LightningStrike[]> => [[CENTER.lon, CENTER.lat, 1]]
  const lightningRule = (over: Partial<AlertRuleInput> = {}): Partial<AlertRuleInput> => ({
    siteId: null,
    triggers: { ...ruleInput().triggers, cellDbz: { enabled: false, minDbz: 55 }, lightning: { enabled: true, minStrikes: 1 } },
    ...over,
  })

  it('avisa una vez por intervalo aunque cada cubo traiga descargas', async () => {
    const h = harness({ loadStrikes: near })
    await withRule(h, lightningRule())
    h.feed.buckets = [bucket('2026-07-11T02:55:00'), bucket('2026-07-11T03:00:00')]

    await runTick(h.deps)
    h.now = new Date('2026-07-11T03:14:00Z')
    h.feed.buckets.push(bucket('2026-07-11T03:05:00'))
    await runTick(h.deps)
    expect(h.sent).toHaveLength(1)
    // El cubo más reciente, enlazado a su final.
    expect(h.sent[0]!.url).toContain('/20260711T030500?layers=lightning')

    // Pasado el intervalo, un cubo nuevo sí avisa.
    h.now = new Date('2026-07-11T03:45:00Z')
    h.feed.buckets.push(bucket('2026-07-11T03:35:00'))
    await runTick(h.deps)
    expect(h.sent).toHaveLength(2)
  })

  it('sin intervalo mínimo, releer la ventana no repite el mismo cubo', async () => {
    const h = harness({ loadStrikes: near })
    await withRule(h, lightningRule({ minIntervalS: 0 }))
    h.feed.buckets = [bucket('2026-07-11T03:00:00')]
    await runTick(h.deps)
    expect((await runTick(h.deps)).skipped.duplicate).toBe(1)
    expect(h.sent).toHaveLength(1)
  })

  it('si R2 falla, el tick siguiente lo reintenta, y los demás cubos no se pierden', async () => {
    let broken = true
    const h = harness({
      loadStrikes: async (key) => {
        if (broken && key.includes('03:00')) throw new Error('404')
        return key.includes('03:00') ? near() : []
      },
    })
    await withRule(h, lightningRule())
    h.feed.buckets = [bucket('2026-07-11T02:55:00'), bucket('2026-07-11T03:00:00')]
    expect((await runTick(h.deps)).errors).toBe(1)
    expect(h.sent).toHaveLength(0)
    broken = false
    await runTick(h.deps)
    expect(h.sent).toHaveLength(1)
  })

  it('un cubo más viejo que la ventana no avisa', async () => {
    const h = harness({ loadStrikes: near })
    await withRule(h, lightningRule())
    h.feed.buckets = [bucket('2026-07-11T02:30:00')]
    await runTick(h.deps)
    expect(h.sent).toHaveLength(0)
  })

  it('no lee nada si ninguna regla pide rayos', async () => {
    const loadStrikes = vi.fn(near)
    const h = harness({ loadStrikes })
    await withRule(h)
    h.feed.buckets = [bucket('2026-07-11T03:00:00')]
    await runTick(h.deps)
    expect(loadStrikes).not.toHaveBeenCalled()
  })

  it('el tope diario frena los rayos pero nunca un tornado', async () => {
    const h = harness({ loadStrikes: near })
    const rule = lightningRule({ dailyCap: 1, minIntervalS: 0 })
    rule.triggers = { ...rule.triggers!, tvs: { enabled: true, ignoreQuiet: true } }
    await withRule(h, rule)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.buckets = [bucket('2026-07-11T02:55:00'), bucket('2026-07-11T03:00:00')]
    expect((await runTick(h.deps)).skipped.cap).toBe(1)

    h.feed.rows = [cellRow({ kind: 'meso', cell_id: '7', attrs: { tvs: true, strength_rank: 9 } })]
    await runTick(h.deps)
    expect(h.sent.at(-1)!.title).toContain('tornado')
  })
})

describe('runTick — radar caído', () => {
  it('avisa una sola vez mientras el last_seen_at no cambie', async () => {
    const h = harness({
      listRadars: async () => [radar({ last_seen_at: '2026-07-11T02:00:00' })],
    })
    await withRule(h, {
      minIntervalS: 0,
      triggers: {
        ...ruleInput().triggers,
        cellDbz: { enabled: false, minDbz: 55 },
        radarDown: { enabled: true, minMinutes: 30 },
      },
    })
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())

    const first = await runTick(h.deps)
    expect(first.notified).toBe(1)
    expect(h.sent[0]!.title).toContain('BYX')

    const second = await runTick(h.deps)
    expect(second.skipped.duplicate).toBe(1)
    expect(h.sent).toHaveLength(1)
  })

  it('una regla de punto solo vigila el radar que la cubre, no todo el catálogo', async () => {
    const down = '2026-07-11T02:00:00'
    const h = harness({
      listRadars: async () => [
        radar({ last_seen_at: down }),
        radar({ site_id: 'ICT', lat: 37.654, lon: -97.443, last_seen_at: down }),
      ],
    })
    await withRule(h, {
      siteId: null,
      triggers: {
        ...ruleInput().triggers,
        cellDbz: { enabled: false, minDbz: 55 },
        radarDown: { enabled: true, minMinutes: 30 },
      },
    })
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())

    await runTick(h.deps)

    expect(h.sent.map(x => x.title)).toEqual([expect.stringContaining('BYX')])
  })

  it('un radar fresco no dispara', async () => {
    const h = harness({
      listRadars: async () => [radar({ last_seen_at: '2026-07-11T03:05:00' })],
    })
    await withRule(h, {
      triggers: {
        ...ruleInput().triggers,
        cellDbz: { enabled: false, minDbz: 55 },
        radarDown: { enabled: true, minMinutes: 30 },
      },
    })
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())

    const report = await runTick(h.deps)

    expect(report.notified).toBe(0)
  })
})

describe('texto de la notificación', () => {
  it('sale en el idioma del dispositivo', async () => {
    const h = harness()
    await h.dal.upsertDevice('h1', {
      endpoint: device().endpoint,
      keys: { p256dh: 'p', auth: 'a' },
      platform: 'web',
      locale: 'en-US',
    })
    await h.dal.createRule('h1', ruleInput())
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [cellRow()]

    await runTick(h.deps)

    expect(h.sent[0]!.title).toBe('Strong cell — BYX')
  })
})

describe('agrupación por volumen', () => {
  it('dos sitios en el mismo lote se evalúan por separado', async () => {
    const h = harness({
      listRadars: async () => [radar(), radar({ site_id: 'AMX', lat: 25.6, lon: -80.4 })],
    })
    await withRule(h, { siteId: null, minIntervalS: 0 } as Partial<AlertRuleInput>)
    await h.dal.setCursor(PHENOMENA_CURSOR, '2026-07-11T03:00:00', NOW.toISOString())
    h.feed.rows = [
      cellRow(),
      cellRow({ site_id: 'AMX', cell_id: 'B1', created_at: '2026-07-11T03:08:40' }),
    ]

    const report = await runTick(h.deps)

    expect(report.notified).toBe(2)
    expect(h.sent.map(s => s.tag).sort()).toEqual(['cell_dbz:AMX:B1', 'cell_dbz:BYX:A0'])
  })
})

const _phenomenon: Phenomenon = cellRow()
void _phenomenon
