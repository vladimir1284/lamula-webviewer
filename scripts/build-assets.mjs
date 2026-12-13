import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { execSync } from 'child_process'
import path from 'path'
import { fileURLToPath } from 'url'

// Iconos y favicons a partir de las fuentes de marca (D62, logo «herradura»).
//
// Fuentes (commiteadas, editar SOLO estas):
//   logo.svg                    símbolo a color, viewBox 0 0 100 100 (cuadrado)
//   assets/brand/favicon.svg    el mismo símbolo, sigue el tema de la pestaña
//                               (prefers-color-scheme) — se copia tal cual
//   assets/brand/app-icon.svg   icono con fondo Tinta 900 y esquinas de app
//
// Todo el símbolo son paths rellenos (sin stroke, mask ni texto): ImageMagick
// lo rasteriza igual que el navegador, sin depender del delegado SVG.
//
// Sigue siendo NO determinista en bytes (convert mete metadatos): ver la skill
// .claude/skills/discard-generated-assets cuando no se tocó ninguna fuente.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const publicDir = path.join(rootDir, 'public')
const brandDir = path.join(rootDir, 'assets', 'brand')
const scratchDir = path.join(rootDir, '.temp_assets')

mkdirSync(publicDir, { recursive: true })
mkdirSync(scratchDir, { recursive: true })

const logoSvg = path.join(rootDir, 'logo.svg')
const appIconSvg = path.join(brandDir, 'app-icon.svg')

console.log('Copiando logo.svg y favicon.svg...')
// public/logo.svg también es la marca de agua del export (F7.2)
copyFileSync(logoSvg, path.join(publicDir, 'logo.svg'))
copyFileSync(path.join(brandDir, 'favicon.svg'), path.join(publicDir, 'favicon.svg'))

const png = (src, size, name) => {
  console.log(`Generando ${name} (${size}x${size})...`)
  execSync(`convert -background none -density 384 "${src}" -resize ${size}x${size} "${path.join(publicDir, name)}"`)
}

// Favicons: el símbolo sobre transparente (los agujeros de la herradura son
// recortes reales, se ve el color de la pestaña).
for (const s of [16, 32, 48]) png(logoSvg, s, `favicon-${s}x${s}.png`)

// Iconos de app / PWA / iOS: con fondo propio, nunca transparentes (Android y
// iOS rellenan la transparencia con negro o blanco a su criterio).
for (const s of [192, 512]) {
  png(appIconSvg, s, `icon-${s}.png`)
  png(appIconSvg, s, `android-chrome-${s}x${s}.png`)
}
png(appIconSvg, 180, 'apple-touch-icon.png')

console.log('Generando favicon.ico...')
execSync(`convert "${path.join(publicDir, 'favicon-16x16.png')}" "${path.join(publicDir, 'favicon-32x32.png')}" "${path.join(publicDir, 'favicon-48x48.png')}" "${path.join(publicDir, 'favicon.ico')}"`)

// La tarjeta Open Graph (public/og-image.jpg) NO se genera: es una captura
// real del visor, commiteada a mano (D59). Rehacerla con el nuevo estilo es
// tarea manual de la fase 6 del rediseño.

console.log('Escribiendo site.webmanifest...')
const webManifest = {
  name: 'LAMULA WebViewer',
  short_name: 'LAMULA',
  description: 'Visualizador Web de productos de radar NEXRAD Level III',
  icons: [
    { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
    { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' },
  ],
  // Tinta 900 / Blanco: los mismos valores que --lm-inverse y --lm-surface
  theme_color: '#141A2A',
  background_color: '#FFFFFF',
  display: 'standalone',
  orientation: 'any',
  start_url: '/',
}
writeFileSync(path.join(publicDir, 'site.webmanifest'), JSON.stringify(webManifest, null, 2))

rmSync(scratchDir, { recursive: true, force: true })
console.log('Iconos y favicons generados.')
