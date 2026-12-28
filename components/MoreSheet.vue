<script setup lang="ts">
import { computed } from 'vue'

// Menú «Más» de móvil (D62): lo que en escritorio vive en la barra superior
// derecha — preferencias, anotar, exportar y opinión.
//
// Los accesos a datos (Celdas/Tendencia/VWP) NO están aquí: el panel de
// capas los muestra en los dos tamaños, como en la maqueta de escritorio.
//
// Testids con sufijo `-mobile` a propósito: los mismos controles existen en
// `MapToolbar.vue` para `md:`, y dos nodos con el mismo `data-testid` rompen
// el modo estricto de Playwright aunque uno esté oculto. Mismo patrón que ya
// usaban los dos botones ☰ del timebar antes del rediseño.

withDefaults(defineProps<{
  open: boolean
  /** oculta lo que no existe en la vista de mosaico */
  showAnnotations?: boolean
  showFeedback?: boolean
  /** el plano demo no tiene servidor de push detrás */
  showAlerts?: boolean
  unreadFeedbackCount?: number
}>(), {
  showAnnotations: true,
  showFeedback: true,
  showAlerts: true,
  unreadFeedbackCount: 0,
})

const emit = defineEmits<{
  close: []
  prefs: []
  alerts: []
  annotations: []
  export: []
  feedback: []
}>()

const { t, locale, locales, setLocale } = useI18n()
// Rotulado en el idioma de DESTINO: quien lo busca no lee el actual.
const otherLocale = computed(() => locales.value.find(l => l.code !== locale.value))

function choose(fn: () => void) {
  emit('close')
  fn()
}
</script>

<template>
  <LmSheet
    :open="open"
    testid="more-sheet"
    height="half"
    :title="t('map.toolbar.more')"
    :close-label="t('common.close')"
    @close="emit('close')"
  >
    <section class="flex flex-col gap-2">
      <button
        type="button"
        data-testid="prefs-open-mobile"
        class="flex min-h-lm-touch items-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => emit('prefs'))"
      >
        {{ t('map.toolbar.prefs') }}
      </button>
      <button
        v-if="otherLocale"
        type="button"
        data-testid="locale-switch-mobile"
        :lang="otherLocale.code"
        class="flex min-h-lm-touch items-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => setLocale(otherLocale!.code))"
      >
        {{ otherLocale.name }}
      </button>
      <button
        v-if="showAnnotations"
        type="button"
        data-testid="annotations-open-mobile"
        class="flex min-h-lm-touch items-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => emit('annotations'))"
      >
        {{ t('map.toolbar.annotations') }}
      </button>
      <button
        type="button"
        data-testid="export-open-mobile"
        class="flex min-h-lm-touch items-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => emit('export'))"
      >
        {{ t('map.toolbar.export') }}
      </button>
      <button
        v-if="showAlerts"
        type="button"
        data-testid="alerts-open-mobile"
        class="flex min-h-lm-touch items-center rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => emit('alerts'))"
      >
        {{ t('map.toolbar.alerts') }}
      </button>
      <button
        v-if="showFeedback"
        type="button"
        data-testid="menu-feedback-open-mobile"
        class="flex min-h-lm-touch items-center justify-between rounded-lm-md border border-lm-border bg-lm-surface-muted px-3 text-left text-lm-body text-lm-text"
        @click="choose(() => emit('feedback'))"
      >
        <span>{{ t('map.toolbar.feedback') }}</span>
        <span v-if="unreadFeedbackCount > 0" class="h-2 w-2 rounded-full bg-lm-alert-dot" />
      </button>
    </section>
  </LmSheet>
</template>
