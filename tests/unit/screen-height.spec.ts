// El alto del visor. Ningún emulador reproduce la barra de direcciones de un
// móvil (ahí `vh` y `dvh` valen lo mismo), así que esto no se puede medir en
// e2e: se vigila que nadie vuelva a `h-screen`, que dejaba la barra de tiempo
// fuera de la pantalla.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8')

describe('alto de pantalla', () => {
  it('.lm-screen acaba en 100dvh, con 100vh de respaldo', () => {
    const rule = /\.lm-screen \{([^}]*)\}/.exec(read('assets/css/tailwind.css'))![1]!
    expect(rule.match(/height: [^;]+/g)).toEqual(['height: 100vh', 'height: 100dvh'])
  })

  it.each([
    'pages/index.vue',
    'pages/mosaic/index.vue',
    'pages/[site]/[product]/[[time]].vue',
    'pages/mosaic/[domain]/[product]/[[time]].vue',
  ])('%s usa .lm-screen', (path) => {
    expect(read(path)).toContain('lm-screen')
    expect(read(path)).not.toMatch(/[\s"]h-screen/)
  })
})
