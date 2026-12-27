// Aviso «Radar más cercano a tu ubicación» (D62).
//
// La raíz elige el radar y deja una marca; el viewer la lee en la navegación
// siguiente y muestra el aviso unos segundos. Va en `sessionStorage` y no en
// la URL a propósito: no es estado compartible (D23) y en la URL viajaría a
// quien reciba el enlace, que no eligió nada por cercanía.
//
// La marca se consume al leerla: recargar el viewer no vuelve a avisar de
// algo que el usuario ya vio.
export const NEARBY_FLAG_KEY = 'lamula:nearby'

/** Segundos que dura el aviso. Lo bastante para leerlo, no tanto como para estorbar. */
export const NEARBY_NOTICE_MS = 4000

/** Devuelve el sitio marcado y borra la marca. `null` si no había ninguna. */
export function takeNearbyFlag(): string | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const site = sessionStorage.getItem(NEARBY_FLAG_KEY)
    if (site) sessionStorage.removeItem(NEARBY_FLAG_KEY)
    return site
  }
  catch {
    return null // modo privado: sin aviso, nada más
  }
}
