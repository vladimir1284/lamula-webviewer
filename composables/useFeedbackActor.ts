import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useActor } from '@xstate/vue'
import type { FeedbackContext, FeedbackSubmission } from '#shared/contract'
import { feedbackMachine } from '../machines/feedback'
import { shouldShowNudge } from '../utils/feedback/nudge'

const NUDGE_CHECK_MS = 10_000

/**
 * Feedback de usuarios (D39) montado en una página del visor: actor de
 * `feedbackMachine`, carga inicial de "mis mensajes", sondeo del nudge y el
 * contexto de mapa que viaja con cada envío.
 *
 * Lo comparten el visor de un solo radar y el de mosaico (D58). Antes cada
 * página llevaba su copia y la del mosaico ya había perdido el corte del plano
 * demo — sin base de feedback, pedía `FETCH_MINE` igual.
 *
 * `viewContext` aporta solo lo propio de la vista (sitio o dominio, hora,
 * capas…); la URL, el build, el idioma y el user agent los añade este
 * composable para que las dos vistas manden siempre los mismos campos comunes.
 */
export function useFeedbackActor(viewContext: () => FeedbackContext) {
  const route = useRoute()
  const config = useRuntimeConfig()
  // plano demo (D57): no hay base de feedback
  const enabled = !config.public.demoJob

  const { snapshot, send } = useActor(feedbackMachine)
  const ctx = computed(() => snapshot.value.context)

  let nudgeInterval: ReturnType<typeof setInterval> | null = null
  onMounted(() => {
    if (!enabled) return
    send({ type: 'FETCH_MINE' })
    nudgeInterval = setInterval(() => {
      send({ type: 'CHECK_NUDGE', nowMs: Date.now() })
    }, NUDGE_CHECK_MS)
  })
  onBeforeUnmount(() => {
    if (nudgeInterval) clearInterval(nudgeInterval)
    nudgeInterval = null
  })

  function switchTab(tab: 'submit' | 'mine') {
    send({ type: 'SWITCH_TAB', tab })
    if (tab === 'mine') send({ type: 'FETCH_MINE' })
  }

  function submit(payload: FeedbackSubmission) {
    send({ type: 'SUBMIT_FEEDBACK', submission: payload })
    send({ type: 'FETCH_MINE' })
  }

  const mapContext = computed<FeedbackContext>(() => ({
    url: route.fullPath,
    ...viewContext(),
    buildId: config.public.buildId,
    locale: typeof navigator !== 'undefined' ? navigator.language : 'es-ES',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
  }))

  const showNudge = computed(() => {
    if (!enabled || typeof window === 'undefined') return false
    return shouldShowNudge(ctx.value.identity.nudge, ctx.value.sessionStartTimeMs, Date.now())
  })

  return { snapshot, send, ctx, switchTab, submit, mapContext, showNudge }
}
