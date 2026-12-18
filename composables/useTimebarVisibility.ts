// Barra de tiempo plegada o desplegada (D62).
//
// Clave propia y no un campo de `lamula:prefs`: ese documento está versionado
// con migraciones (v1…v5) y subirlo de versión por un booleano de chrome
// obliga a tocar cinco ramas de migración y sus tests. Mismo criterio que
// `lamula:theme` y `lamula:recent-sites`.
//
// NO viaja en la URL (D23): plegar la barra es una preferencia de esta
// pantalla, no algo que quien reciba un enlace deba heredar.
const KEY = 'lamula:timebar'

/** Puro: lo que se guarda es «plegada», porque desplegada es el defecto. */
export function isCollapsedValue(v: unknown): boolean {
  return v === 'collapsed'
}

export function loadTimebarCollapsed(): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    return isCollapsedValue(localStorage.getItem(KEY))
  }
  catch {
    return false // storage bloqueado: la barra se ve, que es el defecto
  }
}

export function saveTimebarCollapsed(collapsed: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (collapsed) localStorage.setItem(KEY, 'collapsed')
    else localStorage.removeItem(KEY)
  }
  catch {
    // cuota llena / modo privado: el pliegue vale para esta sesión
  }
}
