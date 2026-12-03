import { onBeforeUnmount } from 'vue'
import type { Ref } from 'vue'

/** Mismo corte que el `md:` de Tailwind. */
const DESKTOP_MQ = '(min-width: 768px)'

/**
 * Panel desplegable que se esconde solo a los `delayMs` de dejar de usarlo
 * (selectores de `RadarProductChip.vue` / `MosaicDomainChip.vue`).
 *
 * Tres reglas, cada una por un fallo concreto:
 *  - Solo en escritorio (md+). En móvil `open` también despliega el estado del
 *    raster y la leyenda (D56), y en táctil no hay hover que pause nada: el
 *    panel se cerraría mientras se lee.
 *  - Un temporizador "blando" (puntero o foco que salen) NO cierra si al vencer
 *    el foco sigue dentro del panel. En táctil `pointerleave` llega justo tras
 *    cada `pointerup`, así que tocar un `<select>` armaba el temporizador con el
 *    selector nativo aún abierto y el panel desaparecía debajo del dedo.
 *  - Tras elegir (`change`) el temporizador es "duro": cierra aunque el foco
 *    siga en el `<select>` — si no, el panel no se iría nunca sin otro click.
 *
 * Los handlers solo corren en cliente, así que `matchMedia` no afecta a la
 * hidratación.
 */
export function useAutoHidePanel(open: Ref<boolean>, panelEl: Ref<HTMLElement | null>, delayMs = 4000) {
  let timer: ReturnType<typeof setTimeout> | null = null

  function clear() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  function arm(force: boolean) {
    clear()
    if (!open.value) return
    if (typeof window === 'undefined' || !window.matchMedia(DESKTOP_MQ).matches) return
    timer = setTimeout(() => {
      timer = null
      if (!force && panelEl.value?.contains(document.activeElement)) return
      open.value = false
    }, delayMs)
  }

  function toggle() {
    open.value = !open.value
    if (open.value) arm(false)
    else clear()
  }

  onBeforeUnmount(clear)

  return {
    toggle,
    /** puntero/foco entran al panel */
    pause: clear,
    /** puntero/foco salen del panel */
    resume: () => arm(false),
    /** se eligió algo en el panel */
    afterChange: () => arm(true),
  }
}
