// El mapa base que acompaña al tema (D62), común a las dos vistas del visor.
//
// Regla: una elección del usuario (URL o `lamula:prefs`) gana siempre; sin
// ella, el mapa sigue al tema al cargar Y cuando el tema cambia en caliente.
// Lo segundo faltaba: el chrome pasaba a claro y el mapa se quedaba oscuro.
import type { BaseMapId } from '#shared/basemaps'
import { defaultBaseForTheme } from '#shared/basemaps'
import { watch } from 'vue'
import { useThemeState, type ResolvedTheme } from './useTheme'
import { chosenBase, loadPrefs } from './useViewerPrefs'

export function useThemeBase(opts: {
  current: () => BaseMapId
  /** `?base=` es estado compartible: al cargar manda sobre todo lo demás */
  inUrl: () => boolean
  /** debe aplicar el mapa SIN guardarlo como elección del usuario */
  select: (base: BaseMapId) => void
}) {
  const { resolved } = useThemeState()
  let applied: ResolvedTheme | null = null

  /** Llamar en `onMounted`, tras cargar las prefs. */
  function applyInitialBase() {
    // La clase de <html> y no `resolved`: la deja puesta el script de <head>,
    // así que no depende de si app.vue montó antes o después que la página.
    applied = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    if (opts.inUrl()) return
    const base = chosenBase(loadPrefs()) ?? defaultBaseForTheme(applied)
    if (base !== opts.current()) opts.select(base)
  }

  watch(resolved, (now) => {
    if (applied === null || now === applied) return
    const previousDefault = defaultBaseForTheme(applied)
    applied = now
    if (chosenBase(loadPrefs())) return
    // Un mapa que no es el del tema anterior lo puso alguien (enlace
    // compartido, elección en el mosaico, `?base=off`): no se toca.
    if (opts.current() === previousDefault) opts.select(defaultBaseForTheme(now))
  })

  return { applyInitialBase }
}
