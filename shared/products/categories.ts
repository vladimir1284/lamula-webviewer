// Qué significa un valor de reflectividad, en palabras (D62).
//
// En táctil no hay cursor: el usuario toca el mapa y lo que recibe es un
// número. «38 dBZ» no dice nada a quien no lee radares, y el objetivo del
// rediseño es que el visor se entienda sin saber leerlos.
//
// **Propuesta pendiente de validación del experto de dominio**, igual que las
// paletas (puerta M2): los cortes salen del uso habitual de la escala NWS,
// no de un documento normativo. Cambiar un corte es cambiar esta tabla y su
// test, nada más — ningún otro módulo los conoce.
//
// Solo aplica a REFLECTIVIDAD. Para velocidad, espectro o acumulados no hay
// una traducción honesta a palabras y la tarjeta muestra valor y unidad a
// secas: `reflectivityCategory` devuelve `null` y quien llama no pinta nada.
import type { RasterProductDef } from './types'

export const REFLECTIVITY_CATEGORIES = [
  'veryLight',
  'light',
  'moderate',
  'strong',
  'veryStrong',
  'hail',
] as const

export type ReflectivityCategory = (typeof REFLECTIVITY_CATEGORIES)[number]

/** Corte inferior de cada categoría, en dBZ. Ordenado de mayor a menor. */
const THRESHOLDS: readonly [number, ReflectivityCategory][] = [
  [60, 'hail'],
  [50, 'veryStrong'],
  [40, 'strong'],
  [30, 'moderate'],
  [15, 'light'],
]

/**
 * Categoría de un valor en dBZ. `null` si el valor no es finito (nodata,
 * range folded, sin raster): quien llama ya sabe mostrar eso de otra manera.
 */
export function reflectivityCategory(dbz: number): ReflectivityCategory | null {
  if (!Number.isFinite(dbz)) return null
  for (const [floor, name] of THRESHOLDS) {
    if (dbz >= floor) return name
  }
  return 'veryLight'
}

/**
 * ¿Este producto se mide en reflectividad? Se decide por la UNIDAD del
 * catálogo y no por el código: un producto nuevo del pipeline en dBZ entra
 * solo, y uno que deje de serlo sale solo.
 */
export function isReflectivity(def: Pick<RasterProductDef, 'unit'> | null | undefined): boolean {
  return def?.unit === 'dBZ'
}

/**
 * Categoría de un producto y un valor, o `null` si el producto no es de
 * reflectividad. Es el único punto de entrada que necesita la interfaz.
 */
export function productCategory(
  def: Pick<RasterProductDef, 'unit'> | null | undefined,
  value: number | null | undefined,
): ReflectivityCategory | null {
  if (!isReflectivity(def) || value == null) return null
  return reflectivityCategory(value)
}
