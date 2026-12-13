#!/usr/bin/env node
/**
 * Puerta de tokens (D62/F4): ninguna clase de color CRUDA de Tailwind ni hex
 * suelto en `components/` ni `pages/`.
 *
 * Por qué una puerta y no confianza: el repo llegó a ~660 clases `slate-*`
 * precisamente porque nada avisaba. Un color crudo nuevo no rompe nada hoy y
 * se nota meses después, cuando el tema oscuro ya no cuadra.
 *
 * Mismo estilo que `check-i18n-raw.mjs`: heurístico, con escape por línea
 * (`tokens-ignore`) y una lista blanca explícita de ficheros.
 *
 * Lo que NO se vigila, a propósito:
 *   - `shared/products/` — la paleta del radar no es parte del tema.
 *   - `utils/map/`, `shared/overlay-theme.ts` — las capas de OL pintan DATOS,
 *     y su color se decide por el tono del fondo (#20), no por el tema de la
 *     interfaz.
 *   - `utils/export/chrome.ts` — tiene su propia tabla `COLORS` (D40), que es
 *     Canvas2D y no CSS.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOTS = ['components', 'pages']

/**
 * Ficheros exentos, con su motivo. Entrar aquí es una decisión, no un
 * descuido: por eso lleva texto.
 */
const ALLOW = new Map([
  // Las miniaturas del selector de mapa base son una APROXIMACIÓN del estilo
  // de cada tesela (OSM beige, CARTO oscuro...). No son color de interfaz: si
  // siguieran al tema dejarían de parecerse al mapa que representan.
  ['components/LayersMenu.vue', 'miniaturas del mapa base'],
  // El color del valor sale de la paleta del producto; el texto encima se
  // elige negro o blanco por luminancia (WCAG), no por el tema.
  ['components/MapPointCard.vue', 'tinta sobre el color del valor'],
  // Color por defecto de una anotación del usuario, que luego él cambia.
  ['components/RadarMap.vue', 'color inicial de anotación'],
])

/** Paletas crudas de Tailwind: lo que el rediseño prohíbe. */
const RAW_PALETTES = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const RAW_CLASS = new RegExp(
  `\\b(?:bg|text|border|ring|divide|placeholder|from|via|to|fill|stroke|accent|outline|shadow|caret|decoration)-(?:${RAW_PALETTES})-\\d{2,3}\\b`,
  'g',
)
/** Hex sueltos. `#RGB`, `#RRGGBB` y `#RRGGBBAA`. */
const HEX = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3}(?:[0-9a-fA-F]{2})?)?\b/g

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (name.endsWith('.vue')) out.push(full)
  }
  return out
}

const findings = []

for (const root of ROOTS) {
  for (const file of walk(root)) {
    const rel = relative(process.cwd(), file)
    if (ALLOW.has(rel)) continue
    const lines = readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, i) => {
      // Escape explícito, y los comentarios de una línea: un comentario que
      // EXPLICA por qué se fue `bg-emerald-900` no puede re-introducirlo.
      if (line.includes('tokens-ignore')) return
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('<!--')) return
      for (const m of line.match(RAW_CLASS) ?? []) {
        findings.push(`${rel}:${i + 1}  clase cruda  ${m}`)
      }
      for (const m of line.match(HEX) ?? []) {
        findings.push(`${rel}:${i + 1}  hex suelto   ${m}`)
      }
    })
  }
}

if (findings.length > 0) {
  console.error('check-tokens: colores fuera del sistema de diseño (D62).')
  console.error('Usa utilidades `lm-*` (ver tailwind.config.ts). Si de verdad')
  console.error('no es color de interfaz, añade el fichero a ALLOW con su motivo')
  console.error('o la línea con un comentario `tokens-ignore`.\n')
  for (const f of findings) console.error('  ' + f)
  console.error(`\n${findings.length} hallazgo(s).`)
  process.exit(1)
}

const scanned = ROOTS.flatMap(r => walk(r)).length
console.log(`check-tokens: ${scanned} componentes sin colores crudos (${ALLOW.size} exentos)`)
