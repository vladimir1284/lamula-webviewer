// Tema claro/oscuro (D62). Preferencia del usuario: 'system' (defecto),
// 'light' o 'dark'. Resuelto = la clase `.dark` en <html>, que es lo único que
// leen los tokens (assets/css/tokens.css).
//
// Por qué clave propia y no un campo más de `lamula:prefs`: la clase se pone
// ANTES de hidratar, desde el script inline de nuxt.config.ts (sin eso la
// página parpadea en claro antes de pasar a oscuro). Ese script no puede
// importar la validación/migración versionada de useViewerPrefs, así que lee
// una clave plana con tres valores posibles y nada más.
import { onMounted, onBeforeUnmount, watch } from 'vue'

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'lamula:theme'

/** `--lm-surface` de cada tema (assets/css/tokens.css), igual que en nuxt.config.ts */
export const THEME_COLORS: Record<ResolvedTheme, string> = { light: '#FFFFFF', dark: '#161C2B' }

export function isThemePref(v: unknown): v is ThemePref {
  return v === 'system' || v === 'light' || v === 'dark'
}

/** Puro: lo usa el componente y los tests unitarios. */
export function resolveTheme(pref: ThemePref, systemDark: boolean): ResolvedTheme {
  if (pref === 'system') return systemDark ? 'dark' : 'light'
  return pref
}

/**
 * Script inline para <head>. Mismo algoritmo que `resolveTheme`, a mano y sin
 * dependencias porque corre antes que Vue. Cualquier excepción (storage
 * bloqueado, modo privado) cae al claro.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var p=localStorage.getItem('${THEME_KEY}');var d=p==='dark'||(p!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

/**
 * Solo lectura/escritura del estado compartido, sin efectos. Lo usa quien
 * necesita leer el tema o cambiarlo (PrefsDialog, el default de mapa base)
 * sin volver a montar los listeners: `useTheme()` registra un watcher y una
 * suscripción a `matchMedia`, así que llamarlo dos veces los duplicaría.
 */
export function useThemeState() {
  return {
    pref: useState<ThemePref>('lm-theme-pref', () => 'system'),
    resolved: useState<ResolvedTheme>('lm-theme-resolved', () => 'light'),
  }
}

/** Efectos del tema. Se llama UNA vez, en app.vue. */
export function useTheme() {
  const { pref, resolved } = useThemeState()

  let mq: MediaQueryList | null = null
  const apply = () => {
    resolved.value = resolveTheme(pref.value, mq?.matches ?? false)
    document.documentElement.classList.toggle('dark', resolved.value === 'dark')
    // La barra del navegador (y la de la app Android) sale de estos dos meta,
    // que nacen condicionados al esquema del SISTEMA: con el tema elegido a
    // mano mostraban el color contrario.
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      meta.setAttribute('content', THEME_COLORS[resolved.value])
    }
  }
  const onSystemChange = () => { if (pref.value === 'system') apply() }

  onMounted(() => {
    try {
      const stored = localStorage.getItem(THEME_KEY)
      if (isThemePref(stored)) pref.value = stored
    }
    catch { /* storage bloqueado: se queda en 'system' */ }
    mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', onSystemChange)
    apply()
  })
  onBeforeUnmount(() => mq?.removeEventListener('change', onSystemChange))

  watch(pref, (p) => {
    try { localStorage.setItem(THEME_KEY, p) }
    catch { /* sin persistencia, el cambio vale para la sesión */ }
    apply()
  })

  return { pref, resolved }
}
