#!/usr/bin/env node
// Genera public/geo/{coast,borders,rivers}.json (#22): Natural Earth 1:50m
// (dominio público) recortado a la extensión de los sitios del viewer ±6°
// (mismo margen que el viento), coordenadas a 2 decimales (~1 km), sin
// propiedades. Uso: node scripts/make-geo.mjs
// Los sitios salen de server/dal/fixtures/radars.json: al añadir un radar
// fuera de la caja, regenerar.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const SOURCES = {
  coast: 'ne_50m_coastline',
  borders: 'ne_50m_admin_0_boundary_lines_land',
  rivers: 'ne_50m_rivers_lake_centerlines',
}
const MARGIN = 6

const radars = JSON.parse(readFileSync('server/dal/fixtures/radars.json', 'utf8'))
const lats = radars.map(r => r.lat)
const lons = radars.map(r => r.lon)
const box = {
  south: Math.min(...lats) - MARGIN,
  north: Math.max(...lats) + MARGIN,
  west: Math.min(...lons) - MARGIN,
  east: Math.max(...lons) + MARGIN,
}
const inside = ([x, y]) => x >= box.west && x <= box.east && y >= box.south && y <= box.north
const r2 = v => Math.round(v * 100) / 100

/** trozos de la línea que quedan dentro de la caja (≥2 puntos) */
function clipLine(coords) {
  const runs = []
  let cur = []
  for (const p of coords) {
    if (inside(p)) cur.push([r2(p[0]), r2(p[1])])
    else {
      if (cur.length >= 2) runs.push(cur)
      cur = []
    }
  }
  if (cur.length >= 2) runs.push(cur)
  return runs
}

mkdirSync('public/geo', { recursive: true })
let total = 0
for (const [name, src] of Object.entries(SOURCES)) {
  const res = await fetch(`${BASE}/${src}.geojson`)
  if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`)
  const fc = await res.json()
  const lines = []
  for (const f of fc.features) {
    const g = f.geometry
    if (!g) continue
    const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
    for (const part of parts) lines.push(...clipLine(part))
  }
  const out = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }] })
  writeFileSync(`public/geo/${name}.json`, out)
  const gz = gzipSync(out).length
  total += gz
  console.log(`${name}: ${lines.length} líneas, ${(out.length / 1024).toFixed(0)} KB, ${(gz / 1024).toFixed(0)} KB gzip`)
}
console.log(`total gzip: ${(total / 1024).toFixed(0)} KB — umbral 500 KB`)
console.log('caja:', JSON.stringify(box))
