import { describe, expect, it } from 'vitest'
import { isThemePref, resolveTheme, THEME_BOOT_SCRIPT, THEME_KEY } from '~/composables/useTheme'

describe('resolveTheme (D62)', () => {
  it('system sigue al sistema', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })
  it('una elección explícita gana al sistema', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('isThemePref', () => {
  it('solo acepta los tres valores', () => {
    for (const v of ['system', 'light', 'dark']) expect(isThemePref(v)).toBe(true)
    for (const v of [null, '', 'auto', 'DARK', 1]) expect(isThemePref(v)).toBe(false)
  })
})

describe('script de arranque', () => {
  // El script de nuxt.config.ts es una copia literal (no puede importar la
  // app). Este canario falla si alguien cambia la clave en un sitio y no en
  // el otro.
  it('lee la misma clave que el composable', () => {
    expect(THEME_BOOT_SCRIPT).toContain(`'${THEME_KEY}'`)
  })
  it('nuxt.config.ts lleva exactamente el mismo script', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    // cwd = raíz del repo (vitest se lanza desde ahí); import.meta.url no es
    // file:// bajo happy-dom
    const cfg = readFileSync(resolve(process.cwd(), 'nuxt.config.ts'), 'utf8')
    expect(cfg).toContain(THEME_BOOT_SCRIPT)
  })
})
