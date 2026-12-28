// Deep link de una alerta: el contrato de URL de la decisión 23, sin UI nueva.
//
// La notificación no necesita pantalla propia para «ver qué pasa»: la ruta del
// viewer ya reproduce el volumen y la celda exactos.
import { isoToPath } from '../url/time-path'
import type { AlertTrigger } from '../contract'

/** Producto raster por defecto del enlace. Reflectividad base: es el que
 *  cualquiera reconoce, y la celda que disparó la alerta se ve en él. Es el
 *  CÓDIGO (N0B = 153), no el mnemónico: la ruta `[site]/[product]` solo acepta
 *  dígitos y con `N0B` tocar la notificación daba un 404. */
export const ALERT_LINK_PRODUCT = 153

export interface AlertLinkInput {
  siteId: string
  volTime: string
  trigger: AlertTrigger
  /** cell_id del NST, si el disparador lo identifica. */
  cellId?: string | null
  /** Prefijo de locale (`/en`), vacío para el idioma por defecto. */
  localePrefix?: string
}

/**
 * Ruta + query de la vista que explica la alerta.
 *
 * `meso` y `tvs` encienden también la capa de mesociclones; si el disparador
 * no identificó la celda del NST (`attrs.storm_id` ausente), se deja el panel
 * abierto sin `?cell=` en vez de inventar un id que el viewer no resolvería.
 */
export function alertDeepLink(input: AlertLinkInput): string {
  const { siteId, volTime, trigger, cellId, localePrefix = '' } = input

  const layers = trigger === 'tvs' || trigger === 'meso'
    ? ['cells', 'meso']
    : trigger === 'lightning'
      ? ['lightning']
      : ['cells']

  const query = new URLSearchParams()
  query.set('layers', layers.join(','))
  if (trigger !== 'lightning' && trigger !== 'radar_down') query.set('panel', 'cells')
  if (cellId) query.set('cell', cellId)

  const path = `${localePrefix}/${siteId}/${ALERT_LINK_PRODUCT}/${isoToPath(volTime)}`
  return `${path}?${query.toString()}`
}
