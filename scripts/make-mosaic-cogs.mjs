#!/usr/bin/env node
// Genera los GeoTIFF SINTÉTICOS del mosaico bajo tests/fixtures/cogs/r2/,
// uno por fila de server/dal/fixtures/mosaic-rasters.json.
//
// Por qué sintéticos y no grabados: los COGs golden de un solo radar son
// bytes reales de R2, pero el pipeline no guarda los compuestos más allá de
// la retención de 72 h y re-grabar destruiría el caso BYX 03:08:18 (ver la
// cabecera de make-mosaic-fixture.mjs). Sin estos ficheros los cuatro r2_key
// del fixture 404ean y ningún e2e del mosaico puede verificar un píxel —
// que era el estado hasta P4.1.
//
// El contenido es un disco de reflectividad que se desplaza un poco en cada
// slot: así un e2e distingue un frame de otro por readback, y a ojo se ve
// que la animación avanza. La geometría sale de la PROPIA fila (proj4,
// width, height, cell_m), de modo que un slot con proj4 recalculado cae en
// el sitio que le toca y no en el del dominio.
//
// TIFF clásico little-endian, Byte, una muestra, strips deflate. No es un
// COG de verdad (sin overviews ni tiles), pero geotiff.js lo lee igual y los
// ~1.1 MB crudos de cada malla 1052x1034 quedan en decenas de KB.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { deflateSync } from 'node:zlib'

const root = process.cwd()
const rows = JSON.parse(readFileSync(join(root, 'server/dal/fixtures/mosaic-rasters.json'), 'utf8'))
const outDir = join(root, 'tests/fixtures/cogs/r2')

const ROWS_PER_STRIP = 64

/** nivel 0 = nodata; el disco va de `min` al centro `max` (shared/products/palette.ts) */
function paint(width, height, index) {
  const data = new Uint8Array(width * height)
  // desplazamiento por slot: el núcleo cruza la malla de SO a NE
  const cx = width * (0.32 + 0.09 * index)
  const cy = height * (0.62 - 0.07 * index)
  const r = Math.min(width, height) * 0.16
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - cx, y - cy) / r
      if (d >= 1) continue
      // perfil radial: borde ~20 dBZ (nivel 106), núcleo ~55 dBZ (nivel 176)
      data[y * width + x] = Math.round(106 + (176 - 106) * (1 - d) ** 1.6)
    }
  }
  return data
}

function tiffBytes(width, height, data, { proj4: projDef, cell_m: cellM }) {
  const stripCount = Math.ceil(height / ROWS_PER_STRIP)
  const strips = []
  for (let s = 0; s < stripCount; s++) {
    const from = s * ROWS_PER_STRIP * width
    const to = Math.min(height, (s + 1) * ROWS_PER_STRIP) * width
    strips.push(deflateSync(Buffer.from(data.subarray(from, to))))
  }

  // Origen de la malla en el CRS de ESTA fila: AEQD centrado, semiejes
  // simétricos (ingest/mosaic/geometry.py), así que la esquina superior
  // izquierda es (-w/2, +h/2) en metros. `projDef` solo se usa para dejar
  // constancia en GeoAsciiParams: la proyección efectiva la fija OL.
  const originX = (-width / 2) * cellM
  const originY = (height / 2) * cellM

  const pixelScale = Buffer.alloc(24)
  pixelScale.writeDoubleLE(cellM, 0)
  pixelScale.writeDoubleLE(cellM, 8)
  pixelScale.writeDoubleLE(0, 16)

  const tiepoint = Buffer.alloc(48)
  for (const [i, v] of [0, 0, 0, originX, originY, 0].entries()) tiepoint.writeDoubleLE(v, i * 8)

  // GTModelTypeGeoKey = 1 (projected), ProjectedCSTypeGeoKey = 32767 (user-defined)
  const geoKeys = Buffer.alloc(24)
  for (const [i, v] of [1, 1, 0, 2, 1024, 0, 1, 1, 3072, 0, 1, 32767].entries()) geoKeys.writeUInt16LE(v, i * 2)
  const geoAscii = Buffer.from(`${projDef}|\0`, 'latin1')

  const stripOffsetsBuf = Buffer.alloc(stripCount * 4)
  const stripCountsBuf = Buffer.alloc(stripCount * 4)

  // bloques fuera de línea (> 4 bytes): se escriben tras los strips
  const blobs = [stripOffsetsBuf, stripCountsBuf, pixelScale, tiepoint, geoKeys, geoAscii]

  let offset = 8
  const stripOffsets = []
  for (const strip of strips) {
    stripOffsets.push(offset)
    offset += strip.length
  }
  for (const [i, o] of stripOffsets.entries()) {
    stripOffsetsBuf.writeUInt32LE(o, i * 4)
    stripCountsBuf.writeUInt32LE(strips[i].length, i * 4)
  }

  const blobOffsets = []
  for (const blob of blobs) {
    blobOffsets.push(offset)
    offset += blob.length + (blob.length % 2) // word-aligned
  }
  const ifdOffset = offset

  const SHORT = 3
  const LONG = 4
  const DOUBLE = 12
  const ASCII = 2
  const tags = [
    [256, LONG, 1, width],
    [257, LONG, 1, height],
    [258, SHORT, 1, 8],
    [259, SHORT, 1, 8], // Deflate
    [262, SHORT, 1, 1], // BlackIsZero
    [273, LONG, stripCount, stripCount === 1 ? stripOffsets[0] : blobOffsets[0]],
    [277, SHORT, 1, 1],
    [278, LONG, 1, ROWS_PER_STRIP],
    [279, LONG, stripCount, stripCount === 1 ? strips[0].length : blobOffsets[1]],
    [284, SHORT, 1, 1],
    [339, SHORT, 1, 1], // uint
    [33550, DOUBLE, 3, blobOffsets[2]],
    [33922, DOUBLE, 6, blobOffsets[3]],
    [34735, SHORT, 12, blobOffsets[4]],
    [34737, ASCII, geoAscii.length, blobOffsets[5]],
  ]

  const ifd = Buffer.alloc(2 + tags.length * 12 + 4)
  ifd.writeUInt16LE(tags.length, 0)
  for (const [i, [tag, type, count, value]] of tags.entries()) {
    const at = 2 + i * 12
    ifd.writeUInt16LE(tag, at)
    ifd.writeUInt16LE(type, at + 2)
    ifd.writeUInt32LE(count, at + 4)
    // SHORT en línea va en los 2 primeros bytes del campo de 4
    if (type === SHORT && count === 1) ifd.writeUInt16LE(value, at + 8)
    else ifd.writeUInt32LE(value, at + 8)
  }
  ifd.writeUInt32LE(0, 2 + tags.length * 12) // sin IFD siguiente

  const header = Buffer.alloc(8)
  header.write('II', 0, 'latin1')
  header.writeUInt16LE(42, 2)
  header.writeUInt32LE(ifdOffset, 4)

  const parts = [header, ...strips]
  for (const blob of blobs) {
    parts.push(blob)
    if (blob.length % 2) parts.push(Buffer.alloc(1))
  }
  parts.push(ifd)
  return Buffer.concat(parts)
}

let total = 0
for (const [index, row] of rows.entries()) {
  const bytes = tiffBytes(row.width, row.height, paint(row.width, row.height, index), row)
  const dest = join(outDir, row.r2_key)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, bytes)
  total += bytes.length
  console.log(`${row.r2_key}  ${(bytes.length / 1024).toFixed(1)} KB  slot ${row.slot_time}`)
}
console.log(`${rows.length} COGs sintéticos, ${(total / 1024).toFixed(1)} KB en total`)
