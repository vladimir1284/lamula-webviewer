// `useState` de Nuxt (estado compartido SSR-safe) no existe fuera de su
// runtime, y `composables/useTheme.ts` lo usa para que la preferencia de tema
// sea la misma en app.vue y en PrefsDialog (D62).
//
// El sustituto es un mapa de refs por clave, que es exactamente el contrato
// que consume el composable: misma clave → misma ref. Se limpia entre tests
// para que una preferencia escrita en uno no se filtre al siguiente.
import { ref, type Ref } from 'vue'
import { beforeEach, vi } from 'vitest'

const states = new Map<string, Ref<unknown>>()

vi.stubGlobal('useState', <T>(key: string, init?: () => T): Ref<T> => {
  let state = states.get(key)
  if (!state) {
    state = ref(init?.()) as Ref<unknown>
    states.set(key, state)
  }
  return state as Ref<T>
})

beforeEach(() => states.clear())
