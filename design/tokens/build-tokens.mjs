#!/usr/bin/env node
// Genera assets/css/tokens.css desde lamula.tokens.json (DTCG). Sin dependencias.
//   node design/tokens/build-tokens.mjs [entrada.json] [salida.css]
// Por defecto lee este directorio y escribe en ./tokens.css. En el repo:
//   node build-tokens.mjs lamula.tokens.json ../../assets/css/tokens.css
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const input = process.argv[2] ?? join(here, 'lamula.tokens.json')
const output = process.argv[3] ?? join(here, 'tokens.css')
const t = JSON.parse(readFileSync(input, 'utf8'))

const rgb = (hex) => {
  const h = hex.replace('#', '')
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ')
}

const lines = [
  '/*',
  ' * Tokens LAMULA «Tinta y cielo» — GENERADO desde design/tokens/lamula.tokens.json.',
  ' * Los colores van como tripletes RGB para que Tailwind admita opacidad (bg-lm-surface/90).',
  ' * Tema: claro por defecto; `.dark` en <html> activa el oscuro (ver useTheme).',
  ' */',
  ':root {',
]
for (const [k, v] of Object.entries(t.color.light)) lines.push(`  --lm-${k}: ${rgb(v.$value)};`)
for (const [k, v] of Object.entries(t.effect.light)) lines.push(`  --lm-${k}: ${v.$value};`)
for (const [k, v] of Object.entries(t.radius)) lines.push(`  --lm-radius-${k}: ${v.$value};`)
for (const [k, v] of Object.entries(t.font.family)) lines.push(`  --lm-font-${k}: ${v.$value};`)
lines.push('  color-scheme: light;', '}', '', '.dark {')
for (const [k, v] of Object.entries(t.color.dark)) lines.push(`  --lm-${k}: ${rgb(v.$value)};`)
for (const [k, v] of Object.entries(t.effect.dark)) lines.push(`  --lm-${k}: ${v.$value};`)
lines.push('  color-scheme: dark;', '}')

writeFileSync(output, lines.join('\n') + '\n')
console.log(`tokens.css escrito en ${output}`)
