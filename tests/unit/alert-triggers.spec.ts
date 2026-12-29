// Disparadores de alerta. Todo puro: sin reloj real, sin red, sin base.
//
// Las coordenadas son deliberadamente simples (un grado de latitud ≈ 111,2 km)
// para que los radios de cada caso se lean sin calculadora.
import { parseViewerRoute } from '~/composables/useViewerRoute'
import { describe, expect, it } from 'vitest'
import type { AlertRule, Phenomenon } from '../../shared/contract'
import { DEFAULT_ALERT_THRESHOLDS } from '../../shared/contract'
import {
  alertDeepLink,
  distanceKm,
  evaluateLightning,
  evaluateRadarDown,
  evaluateVolume,
  inQuietHours,
  minutesOfDay,
} from '../../shared/alerts'

const CENTER = { lat: 25, lon: -80 }
const VOL = '2026-07-11T03:08:18'

const rule = (over: Partial<AlertRule> = {}): AlertRule => ({
  id: 'r1',
  endpointHash: 'h1',
  name: 'Finca',
  enabled: true,
  scope: 'point',
  siteId: 'BYX',
  lat: CENTER.lat,
  lon: CENTER.lon,
  radiusKm: 30,
  quietHours: null,
  minIntervalS: DEFAULT_ALERT_THRESHOLDS.minIntervalS,
  dailyCap: DEFAULT_ALERT_THRESHOLDS.dailyCap,
  triggers: {
    tvs: { enabled: true, ignoreQuiet: true },
    meso: { enabled: false, minRank: DEFAULT_ALERT_THRESHOLDS.mesoMinRank },
    cellDbz: { enabled: false, minDbz: DEFAULT_ALERT_THRESHOLDS.cellMinDbz },
    forecastEntry: { enabled: false, minDbz: DEFAULT_ALERT_THRESHOLDS.forecastMinDbz },
    lightning: { enabled: false, minStrikes: DEFAULT_ALERT_THRESHOLDS.lightningMinStrikes },
    radarDown: { enabled: false, minMinutes: DEFAULT_ALERT_THRESHOLDS.radarDownMinMinutes },
  },
  ...over,
})

const cell = (over: Partial<Phenomenon> = {}, attrs: Record<string, unknown> = {}): Phenomenon => ({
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
  ...over,
})

const meso = (attrs: Record<string, unknown> = {}, over: Partial<Phenomenon> = {}): Phenomenon =>
  cell({ kind: 'meso', cell_id: 'M1', ...over }, { strength_rank: 6, storm_id: 'A0', ...attrs })

describe('distanceKm', () => {
  it('un grado de latitud son ~111,2 km', () => {
    expect(distanceKm(CENTER, { lat: 26, lon: -80 })).toBeCloseTo(111.2, 0)
  })

  it('es cero sobre el mismo punto', () => {
    expect(distanceKm(CENTER, CENTER)).toBe(0)
  })
})

describe('evaluateVolume — tvs y meso', () => {
  it('dispara tvs con attrs.tvs y apunta a la CELDA, no al mesociclón', () => {
    const hits = evaluateVolume({
      rule: rule(),
      siteId: 'BYX',
      volTime: VOL,
      phenomena: [meso({ tvs: true })],
    })
    expect(hits).toHaveLength(1)
    expect(hits[0]!.trigger).toBe('tvs')
    expect(hits[0]!.subjectKey).toBe('BYX:M1')
    // El `?cell=` del viewer espera el cell_id del NST (attrs.storm_id).
    expect(hits[0]!.cellId).toBe('A0')
  })

  it('kind="tvs" NO es la señal: una fila así no dispara nada', () => {
    const hits = evaluateVolume({
      rule: rule(),
      siteId: 'BYX',
      volTime: VOL,
      phenomena: [cell({ kind: 'tvs' })],
    })
    expect(hits).toEqual([])
  })

  it('con tvs y meso activos, una fila con TVS da UN solo impacto', () => {
    const r = rule()
    r.triggers.meso = { enabled: true, minRank: 5 }
    const hits = evaluateVolume({ rule: r, siteId: 'BYX', volTime: VOL, phenomena: [meso({ tvs: true })] })
    expect(hits.map(h => h.trigger)).toEqual(['tvs'])
  })

  it('meso por debajo del rango mínimo no dispara', () => {
    const r = rule()
    r.triggers.tvs = { enabled: false, ignoreQuiet: true }
    r.triggers.meso = { enabled: true, minRank: 5 }
    const hits = evaluateVolume({
      rule: r,
      siteId: 'BYX',
      volTime: VOL,
      phenomena: [meso({ strength_rank: 4 })],
    })
    expect(hits).toEqual([])
  })

  it('un mesociclón sin storm_id deja cellId en null en vez de inventarlo', () => {
    const hits = evaluateVolume({
      rule: rule(),
      siteId: 'BYX',
      volTime: VOL,
      phenomena: [meso({ tvs: true, storm_id: undefined })],
    })
    expect(hits[0]!.cellId).toBeNull()
  })
})

describe('evaluateVolume — cell_dbz', () => {
  const r = (): AlertRule => {
    const x = rule()
    x.triggers.tvs = { enabled: false, ignoreQuiet: true }
    x.triggers.cellDbz = { enabled: true, minDbz: 55 }
    return x
  }

  it('dispara con la celda dentro del radio', () => {
    const hits = evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [cell()] })
    expect(hits).toHaveLength(1)
    expect(hits[0]!.facts.dbz).toBe(60)
    expect(hits[0]!.facts.distanceKm).toBe(0)
  })

  it('no dispara con la celda fuera del radio', () => {
    const far = cell({ lat: 26 }) // ~111 km, radio 30
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [far] })).toEqual([])
  })

  it('scope="site" ignora la distancia', () => {
    const x = r()
    x.scope = 'site'
    const far = cell({ lat: 26 })
    const hits = evaluateVolume({ rule: x, siteId: 'BYX', volTime: VOL, phenomena: [far] })
    expect(hits).toHaveLength(1)
    expect(hits[0]!.facts.distanceKm).toBeNull()
  })

  it('una celda sin dbz_max no dispara un umbral de dBZ', () => {
    // El GAB de NST pagina de a 6: dbz_max puede faltar (D22).
    const sinDbz = cell({}, { dbz_max: undefined })
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [sinDbz] })).toEqual([])
  })

  it('una regla deshabilitada no evalúa nada', () => {
    const x = r()
    x.enabled = false
    expect(evaluateVolume({ rule: x, siteId: 'BYX', volTime: VOL, phenomena: [cell()] })).toEqual([])
  })

  it('una regla de otro sitio no ve estas filas', () => {
    const x = r()
    x.siteId = 'AMX'
    expect(evaluateVolume({ rule: x, siteId: 'BYX', volTime: VOL, phenomena: [cell()] })).toEqual([])
  })
})

describe('evaluateVolume — forecast_entry', () => {
  // Proyector falso: metros AEQD a grados alrededor del centro, con el eje y
  // hacia el norte. Un test de proj4 sería un test de proj4, no del disparador.
  const toLonLat = (xM: number, yM: number): [number, number] => [
    CENTER.lon + xM / 100000,
    CENTER.lat + yM / 111200,
  ]

  const r = (): AlertRule => {
    const x = rule()
    x.triggers.tvs = { enabled: false, ignoreQuiet: true }
    x.triggers.forecastEntry = { enabled: true, minDbz: 50 }
    return x
  }

  it('dispara cuando la celda está fuera y su pronóstico entra', () => {
    // Celda a ~111 km al norte, pronóstico que baja hasta 11 km del centro.
    const approaching = cell({ lat: 26 }, { forecast: [[0, 50], [0, 10]], movement_kt: 30 })
    const hits = evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [approaching], toLonLat })
    expect(hits).toHaveLength(1)
    expect(hits[0]!.trigger).toBe('forecast_entry')
    expect(hits[0]!.facts.distanceKm).toBeCloseTo(111.2, 0)
    expect(hits[0]!.facts.etaMin).toBeGreaterThan(0)
    expect(hits[0]!.facts.speedKt).toBe(30)
  })

  it('no dispara si la celda YA está dentro del radio', () => {
    const inside = cell({}, { forecast: [[0, 5]], movement_kt: 30 })
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [inside], toLonLat })).toEqual([])
  })

  it('no dispara si ningún punto pronosticado entra', () => {
    const away = cell({ lat: 26 }, { forecast: [[0, 200], [0, 300]], movement_kt: 30 })
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [away], toLonLat })).toEqual([])
  })

  it('sin proyector no se evalúa (nunca se adivina la geometría)', () => {
    const approaching = cell({ lat: 26 }, { forecast: [[0, 10]], movement_kt: 30 })
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [approaching] })).toEqual([])
  })

  it('sin movement_kt avisa SIN eta en vez de inventarla', () => {
    const approaching = cell({ lat: 26 }, { forecast: [[0, 10]] })
    const hits = evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [approaching], toLonLat })
    expect(hits).toHaveLength(1)
    expect(hits[0]!.facts.etaMin).toBeNull()
  })

  it('no aplica a scope="site" (no hay radio que cruzar)', () => {
    const x = r()
    x.scope = 'site'
    const approaching = cell({ lat: 26 }, { forecast: [[0, 10]], movement_kt: 30 })
    expect(evaluateVolume({ rule: x, siteId: 'BYX', volTime: VOL, phenomena: [approaching], toLonLat })).toEqual([])
  })

  it('una celda por debajo del umbral de dBZ no cuenta como entrada', () => {
    const weak = cell({ lat: 26 }, { dbz_max: 35, forecast: [[0, 10]], movement_kt: 30 })
    expect(evaluateVolume({ rule: r(), siteId: 'BYX', volTime: VOL, phenomena: [weak], toLonLat })).toEqual([])
  })
})

describe('evaluateLightning', () => {
  const r = (): AlertRule => {
    const x = rule()
    x.triggers.lightning = { enabled: true, minStrikes: 2 }
    return x
  }
  const BUCKET = '2026-07-11T03:05:00'

  it('cuenta solo las descargas dentro del radio y agrupa por cubo', () => {
    const strikes: [number, number, number][] = [
      [-80, 25, 1], // 0 km
      [-80, 25.1, 2], // ~11 km
      [-80, 27, 3], // ~222 km, fuera
    ]
    const hits = evaluateLightning(r(), 'BYX', BUCKET, strikes)
    expect(hits).toHaveLength(1)
    expect(hits[0]!.subjectKey).toBe(`BYX:${BUCKET}`)
    expect(hits[0]!.facts.strikes).toBe(2)
    expect(hits[0]!.facts.nearestKm).toBe(0)
  })

  it('por debajo de minStrikes no dispara', () => {
    expect(evaluateLightning(r(), 'BYX', BUCKET, [[-80, 25, 1]])).toEqual([])
  })

  it('scope="site" no dispara: sería un aviso permanente en temporada', () => {
    const x = r()
    x.scope = 'site'
    expect(evaluateLightning(x, 'BYX', BUCKET, [[-80, 25, 1], [-80, 25, 2]])).toEqual([])
  })

  it('lon va primero en la tupla del contrato', () => {
    // [25, -80] invertido cae en el golfo de Guinea: fuera de cualquier radio.
    expect(evaluateLightning(r(), 'BYX', BUCKET, [[25, -80, 1], [25, -80, 2]])).toEqual([])
  })
})

describe('evaluateRadarDown', () => {
  const r = (): AlertRule => {
    const x = rule()
    x.triggers.radarDown = { enabled: true, minMinutes: 30 }
    return x
  }
  const NOW = new Date('2026-07-11T04:00:00Z')

  it('dispara pasado el umbral y marca el estado, no el instante de aviso', () => {
    const hits = evaluateRadarDown(r(), 'BYX', '2026-07-11T03:00:00', NOW)
    expect(hits).toHaveLength(1)
    expect(hits[0]!.facts.ageMin).toBe(60)
    // La clave lleva el last_seen_at: un radar caído tres días avisa UNA vez.
    expect(hits[0]!.subjectKey).toBe('BYX:2026-07-11T03:00:00')
  })

  it('no dispara por debajo del umbral', () => {
    expect(evaluateRadarDown(r(), 'BYX', '2026-07-11T03:50:00', NOW)).toEqual([])
  })

  it('un radar que nunca reportó no es una caída', () => {
    expect(evaluateRadarDown(r(), 'BYX', null, NOW)).toEqual([])
  })

  it('el ISO naive del contrato se lee como UTC', () => {
    // Sin la Z, `new Date` usaría la zona local y el test fallaría fuera de UTC.
    const hits = evaluateRadarDown(r(), 'BYX', '2026-07-11T02:00:00', NOW)
    expect(hits[0]!.facts.ageMin).toBe(120)
  })
})

describe('inQuietHours', () => {
  const at = (iso: string): Date => new Date(iso)

  it('intervalo normal dentro del mismo día', () => {
    const q = { fromMinute: 13 * 60, toMinute: 14 * 60, tz: 'UTC' }
    expect(inQuietHours(q, at('2026-07-11T13:30:00Z'))).toBe(true)
    expect(inQuietHours(q, at('2026-07-11T12:30:00Z'))).toBe(false)
  })

  it('intervalo que CRUZA la medianoche', () => {
    const q = { fromMinute: 22 * 60, toMinute: 7 * 60, tz: 'UTC' }
    expect(inQuietHours(q, at('2026-07-11T23:00:00Z'))).toBe(true)
    expect(inQuietHours(q, at('2026-07-11T03:00:00Z'))).toBe(true)
    expect(inQuietHours(q, at('2026-07-11T12:00:00Z'))).toBe(false)
  })

  it('respeta la zona horaria de la regla', () => {
    const q = { fromMinute: 22 * 60, toMinute: 7 * 60, tz: 'America/New_York' }
    // 03:00 UTC son las 23:00 del día anterior en Nueva York: silencio.
    expect(inQuietHours(q, at('2026-07-11T03:00:00Z'))).toBe(true)
    // 15:00 UTC son las 11:00: no.
    expect(inQuietHours(q, at('2026-07-11T15:00:00Z'))).toBe(false)
  })

  it('sin horas de silencio nunca calla', () => {
    expect(inQuietHours(null, at('2026-07-11T03:00:00Z'))).toBe(false)
  })

  it('un intervalo degenerado no silencia para siempre', () => {
    const q = { fromMinute: 60, toMinute: 60, tz: 'UTC' }
    expect(inQuietHours(q, at('2026-07-11T01:00:00Z'))).toBe(false)
  })

  it('una zona inválida cae a UTC en vez de tumbar el tick', () => {
    expect(minutesOfDay(at('2026-07-11T03:30:00Z'), 'No/Existe')).toBe(3 * 60 + 30)
  })
})

describe('alertDeepLink', () => {
  it('abre el volumen y la celda con el panel de celdas', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'cell_dbz', cellId: 'A0' })
    expect(url).toBe('/BYX/153/20260711T030818?layers=cells&panel=cells&cell=A0')
  })

  it('tvs y meso encienden también la capa de mesociclones', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'tvs', cellId: 'A0' })
    expect(url).toContain('layers=cells%2Cmeso')
  })

  it('sin celda no inventa un ?cell=', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'meso', cellId: null })
    expect(url).not.toContain('cell=')
  })

  it('rayos abren su capa y ningún panel', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'lightning' })
    expect(url).toBe('/BYX/153/20260711T030818?layers=lightning')
  })

  it('el producto es uno que la ruta del visor acepta', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'cell_dbz', cellId: 'A0' })
    const [, site, product, time] = new URL(url, 'http://x').pathname.split('/')
    const route = { params: { site, product, time }, query: {} } as unknown as Parameters<typeof parseViewerRoute>[0]
    expect(parseViewerRoute(route)).toMatchObject({ site: 'BYX', product: 153 })
  })

  it('respeta el prefijo de locale', () => {
    const url = alertDeepLink({ siteId: 'BYX', volTime: VOL, trigger: 'cell_dbz', cellId: 'A0', localePrefix: '/en' })
    expect(url.startsWith('/en/BYX/')).toBe(true)
  })
})
