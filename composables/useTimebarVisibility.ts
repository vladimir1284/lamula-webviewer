// Barra de tiempo plegada o desplegada (D62).
//
// Por defecto se pliega SOLA a los 5 s: enseña que existe y deja el mapa
// libre. Lo que el usuario decide a mano manda sobre eso y se guarda:
//   'open'      la abrió él: se queda abierta hasta que la cierre
//   'collapsed' la cerró él: arranca plegada
//   (ausente)   nunca decidió: visible 5 s y se pliega
//
// Clave propia y no un campo de `lamula:prefs`: ese documento está versionado
// con migraciones (v1…v5) y subirlo de versión por un dato de chrome obliga a
// tocar cinco ramas de migración y sus tests. Mismo criterio que
// `lamula:theme` y `lamula:recent-sites`.
//
// NO viaja en la URL (D23): plegar la barra es una preferencia de esta
// pantalla, no algo que quien reciba un enlace deba heredar.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'

const KEY = 'lamula:timebar'
export const TIMEBAR_AUTO_HIDE_MS = 5000

export type TimebarChoice = 'open' | 'collapsed' | null

/** Puro: cualquier valor desconocido equivale a «nunca decidió». */
export function parseTimebarChoice(v: unknown): TimebarChoice {
  return v === 'open' || v === 'collapsed' ? v : null
}

function loadChoice(): TimebarChoice {
  try {
    return parseTimebarChoice(localStorage.getItem(KEY))
  }
  catch {
    return null // storage bloqueado: comportamiento por defecto
  }
}

function saveChoice(choice: 'open' | 'collapsed'): void {
  try {
    localStorage.setItem(KEY, choice)
  }
  catch {
    // cuota llena / modo privado: la elección vale para esta página
  }
}

/**
 * @param ready la barra ya está dibujada: los 5 s cuentan desde que se ve, no
 *   desde que se montó la página.
 */
export function useTimebar(ready: Ref<boolean>) {
  // Se lee TRAS montar: `localStorage` no existe en SSR.
  const collapsed = ref(false)
  /** ya no se pliega sola: el usuario decidió, o la está usando */
  let settled = false
  let mounted = false
  let hovering = false
  let timer: ReturnType<typeof setTimeout> | null = null

  function stop() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function schedule() {
    stop()
    if (settled || hovering || !mounted || !ready.value) return
    timer = setTimeout(() => {
      timer = null
      settled = true
      collapsed.value = true
    }, TIMEBAR_AUTO_HIDE_MS)
  }

  function toggle() {
    settled = true
    stop()
    collapsed.value = !collapsed.value
    saveChoice(collapsed.value ? 'collapsed' : 'open')
  }

  /** Tocar la barra la fija en esta página: ocultarla mientras se usa —o con
   *  la animación recién arrancada— quitaría el botón de pausa de la mano. */
  function hold() {
    settled = true
    stop()
  }

  /** El ratón encima solo aplaza: al salir se vuelven a contar los 5 s. */
  function hover(inside: boolean) {
    hovering = inside
    schedule()
  }

  onMounted(() => {
    mounted = true
    const choice = loadChoice()
    if (choice) settled = true
    collapsed.value = choice === 'collapsed'
    schedule()
  })
  watch(ready, schedule)
  onBeforeUnmount(stop)

  return { collapsed, toggle, hold, hover }
}
