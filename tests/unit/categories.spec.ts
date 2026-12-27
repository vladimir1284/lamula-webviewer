// Categorías de reflectividad en palabras (D62). Propuesta pendiente de
// validación del experto, como las paletas: este test fija los cortes para que
// cambiarlos sea una decisión y no un descuido.
import { describe, expect, it } from 'vitest'
import { productCategory, reflectivityCategory, isReflectivity, REFLECTIVITY_CATEGORIES } from '#shared/products'

describe('reflectivityCategory (D62)', () => {
  it('asigna cada tramo a su categoría', () => {
    expect(reflectivityCategory(-10)).toBe('veryLight')
    expect(reflectivityCategory(14.9)).toBe('veryLight')
    expect(reflectivityCategory(15)).toBe('light')
    expect(reflectivityCategory(29.9)).toBe('light')
    expect(reflectivityCategory(30)).toBe('moderate')
    expect(reflectivityCategory(39.9)).toBe('moderate')
    expect(reflectivityCategory(40)).toBe('strong')
    expect(reflectivityCategory(49.9)).toBe('strong')
    expect(reflectivityCategory(50)).toBe('veryStrong')
    expect(reflectivityCategory(59.9)).toBe('veryStrong')
    expect(reflectivityCategory(60)).toBe('hail')
    expect(reflectivityCategory(94.5)).toBe('hail')
  })

  it('cada corte pertenece a la categoría de arriba, no a la de abajo', () => {
    // El borde es donde se equivoca una tabla mal escrita: 30 es «moderada»,
    // no el último valor de «ligera».
    for (const floor of [15, 30, 40, 50, 60]) {
      expect(reflectivityCategory(floor)).not.toBe(reflectivityCategory(floor - 0.1))
    }
  })

  it('un valor no finito no tiene categoría', () => {
    expect(reflectivityCategory(Number.NaN)).toBeNull()
    expect(reflectivityCategory(Number.POSITIVE_INFINITY)).toBeNull()
  })

  it('cubre las seis categorías declaradas y ninguna más', () => {
    const seen = new Set(
      [-5, 20, 35, 45, 55, 70].map(v => reflectivityCategory(v)),
    )
    expect([...seen].sort()).toEqual([...REFLECTIVITY_CATEGORIES].sort())
  })
})

describe('isReflectivity / productCategory', () => {
  it('solo los productos en dBZ tienen categoría', () => {
    expect(isReflectivity({ unit: 'dBZ' })).toBe(true)
    expect(isReflectivity({ unit: 'kt' })).toBe(false)
    expect(isReflectivity(null)).toBe(false)
    expect(isReflectivity(undefined)).toBe(false)
  })

  it('un producto que no es de reflectividad no recibe palabras', () => {
    expect(productCategory({ unit: 'kt' }, 38)).toBeNull()
    expect(productCategory({ unit: 'in' }, 2)).toBeNull()
  })

  it('sin valor (nodata / range folded) tampoco hay categoría', () => {
    expect(productCategory({ unit: 'dBZ' }, null)).toBeNull()
    expect(productCategory({ unit: 'dBZ' }, undefined)).toBeNull()
  })

  it('un producto en dBZ con valor sí la tiene', () => {
    expect(productCategory({ unit: 'dBZ' }, 38)).toBe('moderate')
  })
})
