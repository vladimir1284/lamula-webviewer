<script setup lang="ts">
// Hoja / panel del sistema de diseño (D62). Una sola pieza para los dos
// tamaños de pantalla: hoja inferior en móvil, panel lateral en `md:`.
//
// Absorbe la cadena de ~20 clases que estaba copiada byte a byte en
// LayersMenu.vue y DataModal.vue, junto con su asa y su cabecera.
//
// **Modal abajo, no modal arriba.** En móvil la hoja se abre con `showModal()`:
// trampa de foco, velo y Escape nativos, que es lo que el repo ya usa para sus
// cinco `<dialog>` (D54). En `md:` se abre con `show()`, sin velo y sin
// trampa, porque el panel de capas de escritorio NO debe bloquear el mapa — el
// usuario tiene que poder panear con el panel abierto, igual que con el dock
// de D37 al que sustituye. Lo único que se pierde con `show()` es el Escape
// nativo, así que ahí se escucha a mano.
//
// La decisión se re-evalúa al abrir y mientras está abierta (girar el móvil
// cruza el breakpoint): cambiar de modo exige cerrar y volver a abrir, porque
// `showModal()` sobre un diálogo ya abierto lanza `InvalidStateError`.
//
// El `<dialog>` ocupa el viewport entero aunque su contenido sea un panel
// pegado a un borde: un elemento de caja vacía no tiene tamaño, y entonces ni
// Playwright ni un lector de pantalla lo consideran visible. Como modal eso
// además es lo que recoge el clic en el velo; como panel de escritorio el
// `<dialog>` se vuelve transparente al puntero (`pointer-events-none`) para
// no robarle los clics al mapa, y el panel los recupera.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** título visible; también es el nombre accesible del diálogo */
    title: string
    /** texto del botón de cierre (i18n) */
    closeLabel: string
    /** alto en móvil: 'half' deja ver el mapa, 'full' casi toda la pantalla */
    height?: 'half' | 'full'
    /** lado del panel en md: */
    side?: 'left' | 'right'
    /** ancho del panel en md: */
    width?: string
    /** separación superior del panel en md: (deja sitio a la barra) */
    desktopTop?: string
    testid?: string
  }>(),
  { height: 'half', side: 'right', width: '21rem', desktopTop: '1.25rem', testid: undefined },
)

const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement>()
const DESKTOP_MQ = '(min-width: 768px)'
let mq: MediaQueryList | null = null
/** modo con el que está abierta ahora mismo (null = cerrada) */
const openedAsModal = ref<boolean | null>(null)

function isDesktop(): boolean {
  return mq?.matches ?? false
}

function show() {
  const el = dialog.value
  if (!el) return
  const modal = !isDesktop()
  if (el.open) {
    if (openedAsModal.value === modal) return
    el.close() // cambió el breakpoint: hay que reabrir en el otro modo
  }
  openedAsModal.value = modal
  if (modal) el.showModal()
  else el.show()
}

function hide() {
  openedAsModal.value = null
  if (dialog.value?.open) dialog.value.close()
}

watch(() => props.open, v => (v ? show() : hide()))

function onMediaChange() {
  if (props.open) show()
}

onMounted(() => {
  mq = window.matchMedia(DESKTOP_MQ)
  mq.addEventListener('change', onMediaChange)
  if (props.open) show()
})
onBeforeUnmount(() => {
  mq?.removeEventListener('change', onMediaChange)
  mq = null
})

// Clic en el velo. Un `<dialog>` modal reporta el clic sobre `::backdrop` como
// un clic sobre el propio elemento, así que basta comparar el target; el
// contenido vive en un hijo y nunca coincide.
function onClick(event: MouseEvent) {
  if (openedAsModal.value && event.target === dialog.value) emit('close')
}

// Escape: nativo cuando es modal (evento `cancel`), a mano cuando no lo es.
function onCancel(event: Event) {
  event.preventDefault()
  emit('close')
}
function onKeydown(event: KeyboardEvent) {
  if (openedAsModal.value || event.key !== 'Escape') return
  event.stopPropagation()
  emit('close')
}

// ── Arrastrar el asa hacia abajo para cerrar (solo móvil) ────────────────
// Umbral en px y no en proporción: lo que el pulgar recorre antes de "soltar"
// no depende del alto de la hoja.
const DISMISS_PX = 60
const dragY = ref(0)
let dragFrom: number | null = null

function onHandleDown(event: PointerEvent) {
  if (!openedAsModal.value) return
  dragFrom = event.clientY
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function onHandleMove(event: PointerEvent) {
  if (dragFrom === null) return
  dragY.value = Math.max(0, event.clientY - dragFrom)
}
function onHandleUp() {
  if (dragFrom === null) return
  const dy = dragY.value
  dragFrom = null
  dragY.value = 0
  if (dy > DISMISS_PX) emit('close')
}
</script>

<template>
  <dialog
    :id="testid"
    ref="dialog"
    :data-testid="testid"
    :aria-label="title"
    class="fixed inset-0 z-40 m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 text-lm-text backdrop:bg-[color:var(--lm-scrim)]"
    :class="openedAsModal ? 'pointer-events-auto' : 'pointer-events-none'"
    @click="onClick"
    @cancel="onCancel"
    @keydown="onKeydown"
  >
    <div
      class="pointer-events-auto fixed inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-lm-sheet bg-lm-surface shadow-lm-sheet md:inset-x-auto md:bottom-5 md:top-5 md:rounded-lm-panel md:border md:border-lm-border md:shadow-lm-float"
      :class="[
        // girado, 286 px de separación no dejaban ni un renglón de contenido
        height === 'full' ? 'top-14' : 'top-[286px] [@media(max-height:420px)]:top-3',
        side === 'right' ? 'md:right-5' : 'md:left-5',
      ]"
      :style="{
        transform: dragY ? `translateY(${dragY}px)` : undefined,
        '--lm-sheet-width': width,
        '--lm-sheet-top': desktopTop,
      }"
    >
      <!-- asa: solo móvil. Es el objetivo del arrastre para cerrar, así que
           lleva su propia zona táctil de 44 px aunque la barrita mida 4. -->
      <div
        class="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center pt-2 md:hidden"
        aria-hidden="true"
        @pointerdown="onHandleDown"
        @pointermove="onHandleMove"
        @pointerup="onHandleUp"
        @pointercancel="onHandleUp"
      >
        <div class="h-1 w-9 rounded-full bg-lm-border" />
      </div>

      <div class="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-3 md:pt-4">
        <h2 class="text-lm-title">{{ title }}</h2>
        <LmIconButton
          :label="closeLabel"
          size="sheet"
          :data-testid="testid ? `${testid}-close` : undefined"
          class="md:h-9 md:w-9"
          @click="emit('close')"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </LmIconButton>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
/* El ancho del panel en md: es una prop, así que no puede ser una clase de
   Tailwind: entra por variable CSS. Debajo de md la hoja ocupa todo el ancho. */
@media (min-width: 768px) {
  dialog > div {
    width: var(--lm-sheet-width);
    top: var(--lm-sheet-top);
  }
}
</style>
