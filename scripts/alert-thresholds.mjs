#!/usr/bin/env node
// ¿Cuántos avisos daría cada umbral? Repite los fenómenos guardados por el
// evaluador REAL del motor (`shared/alerts`), sin base de datos ni envíos.
//
//   psql -Atc "SELECT row_to_json(p) FROM phenomena p" > phen.jsonl
//   psql -Atc "SELECT json_agg(r) FROM radars r" > radars.json
//   node scripts/alert-thresholds.mjs phen.jsonl radars.json 2026-12-27
//
// Reglas de punto simuladas: una malla de 5×5 a ±120 km de cada radar con
// datos ese día. La retención del pipeline son ~72 h: hay que volcar los datos
// el mismo día del episodio que se quiera estudiar.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import proj4 from 'proj4'

const require = createRequire(import.meta.url)
const { createJiti } = createRequire(require.resolve('nuxt/package.json'))('jiti')
const root = fileURLToPath(new URL('..', import.meta.url))
const jiti = createJiti(import.meta.url, { alias: { '#shared': `${root}shared` } })
const { evaluateVolume, nearestRadar, distanceKm } = await jiti.import(`${root}shared/alerts/index.ts`)
const { zAlertTriggerConfig, DEFAULT_ALERT_THRESHOLDS: D } = await jiti.import(`${root}shared/contract/index.ts`)

const [phenPath, radarsPath, day] = process.argv.slice(2)
if (!day) {
  console.error('uso: alert-thresholds.mjs <phen.jsonl> <radars.json> <YYYY-MM-DD>')
  process.exit(2)
}

const radars = JSON.parse(readFileSync(radarsPath, 'utf8'))
const volumes = new Map()
for (const line of readFileSync(phenPath, 'utf8').split('\n')) {
  if (!line) continue
  const row = JSON.parse(line)
  if (!row.created_at.startsWith(day)) continue
  if (typeof row.attrs === 'string') row.attrs = JSON.parse(row.attrs)
  // Celdas y mesociclones son productos distintos del mismo volumen.
  const key = `${row.site_id}|${row.vol_time}`
  const v = volumes.get(key) ?? { siteId: row.site_id, volTime: row.vol_time, at: 0, rows: [] }
  v.at = Math.max(v.at, Date.parse(`${row.created_at}Z`))
  v.rows.push(row)
  volumes.set(key, v)
}
const ordered = [...volumes.values()].sort((a, b) => a.at - b.at)
const sites = [...new Set(ordered.map(v => v.siteId))].sort()
const projectors = new Map(radars.filter(r => r.proj4).map(r => [r.site_id, (x, y) => proj4(r.proj4, 'WGS84', [x, y])]))

const points = []
for (const id of sites) {
  const r = radars.find(x => x.site_id === id)
  for (const n of [-120, -60, 0, 60, 120]) {
    for (const e of [-120, -60, 0, 60, 120]) {
      points.push({ lat: r.lat + n / 111.2, lon: r.lon + e / (111.2 * Math.cos(r.lat * Math.PI / 180)) })
    }
  }
}

const base = { id: 'x', endpointHash: 'x', name: 'x', enabled: true, scope: 'point', siteId: null,
  radiusKm: D.radiusKm, quietHours: null, minIntervalS: D.minIntervalS, dailyCap: D.dailyCap }
const only = trigger => zAlertTriggerConfig.parse({ tvs: { enabled: false }, ...trigger })

/** Avisos de una regla en el día, con intervalo mínimo y SIN tope diario. */
function count(rule) {
  const last = new Map()
  let n = 0
  for (const v of ordered) {
    // Lejos del alcance del radio más el pronóstico no hay nada que evaluar.
    if (rule.siteId && rule.siteId !== v.siteId) continue
    const phenomena = rule.scope === 'site' ? v.rows : v.rows.filter(p => distanceKm(rule, p) < rule.radiusKm + 200)
    if (!phenomena.length) continue
    for (const hit of evaluateVolume({ rule, siteId: v.siteId, volTime: v.volTime, phenomena, toLonLat: projectors.get(v.siteId) })) {
      const key = `${hit.trigger}|${hit.subjectKey}`
      if (last.has(key) && v.at - last.get(key) < rule.minIntervalS * 1000) continue
      last.set(key, v.at)
      n++
    }
  }
  return n
}

function row(label, rules) {
  const xs = rules.map(count).sort((a, b) => a - b)
  const q = p => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]
  const pct = Math.round(100 * xs.filter(x => x > 0).length / xs.length)
  const capped = Math.round(100 * xs.filter(x => x >= D.dailyCap).length / xs.length)
  console.log(`| ${label} | ${pct} % | ${q(0.5)} | ${q(0.9)} | ${xs.at(-1)} | ${capped} % |`)
}
const head = title => console.log(`\n${title}\n\n| Umbral | Reglas con algún aviso | Mediana | P90 | Máximo | Llegan al tope (${D.dailyCap}) |\n|---|---|---|---|---|---|`)
const at = triggers => points.map(p => ({ ...base, ...p, triggers: only(triggers) }))

console.log(`Día ${day}: ${ordered.length} volúmenes, ${sites.length} radares (${sites.join(', ')}), ${points.length} puntos.`)
head(`Celda intensa, punto a ${D.radiusKm} km`)
for (const d of [40, 45, 50, 55, 60]) row(`${d} dBZ`, at({ cellDbz: { enabled: true, minDbz: d } }))
head('Celda acercándose')
for (const d of [40, 45, 50, 55]) row(`${d} dBZ`, at({ forecastEntry: { enabled: true, minDbz: d } }))
head('Mesociclón')
for (const n of [1, 3, 5, 7]) row(`rango ${n}`, at({ meso: { enabled: true, minRank: n } }))
head('Firma de tornado')
row('activada', at({ tvs: { enabled: true } }))
head('Celda intensa, 50 dBZ: todos los radares que cubren el punto o solo el más cercano')
const fifty = { cellDbz: { enabled: true, minDbz: 50 } }
row('todos', at(fifty))
row('el más cercano', at(fifty).map(r => ({ ...r, siteId: nearestRadar(r, radars).radar.site_id })))
head('Celda intensa, radar completo')
for (const d of [50, 55, 60]) {
  row(`${d} dBZ`, sites.map(s => ({ ...base, scope: 'site', siteId: s, triggers: only({ cellDbz: { enabled: true, minDbz: d } }) })))
}
