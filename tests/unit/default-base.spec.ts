// Mapa base por defecto según el tema (D62). Puro: la decisión de CUÁNDO
// aplicarlo (solo sin `?base=` en la URL y sin nada guardado) vive en las
// páginas y la cubre e2e/prefs.spec.ts.
import { describe, expect, it } from 'vitest'
import { BASE_MAP_IDS, DEFAULT_BASE_MAP, baseMapTone, defaultBaseForTheme } from '#shared/basemaps'

describe('defaultBaseForTheme (D62)', () => {
  it('claro y sin tema resuelto caen en el default histórico', () => {
    expect(defaultBaseForTheme('light')).toBe(DEFAULT_BASE_MAP)
    expect(defaultBaseForTheme(undefined)).toBe(DEFAULT_BASE_MAP)
  })

  it('oscuro elige un mapa base oscuro', () => {
    expect(defaultBaseForTheme('dark')).toBe('carto-dark')
  })

  it('el default de cada tema tiene el tono de ese tema', () => {
    // La regla que importa no es "carto-dark", es que el fondo del mapa no
    // contradiga al tema: si alguien cambia el id, el tono debe seguir.
    expect(baseMapTone(defaultBaseForTheme('dark'))).toBe('dark')
    expect(baseMapTone(defaultBaseForTheme('light'))).toBe('light')
  })

  it('devuelve siempre un id del catálogo (nunca "off")', () => {
    for (const theme of ['light', 'dark', undefined] as const) {
      expect(BASE_MAP_IDS).toContain(defaultBaseForTheme(theme))
    }
  })
})
