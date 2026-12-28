<script setup lang="ts">
// Barra de herramientas de escritorio (D62): compartir, exportar, anotar |
// tema, más — y, a su derecha, el botón de Capas, que lo pone quien use esta
// barra porque es el único con estado propio.
//
// Solo en `md:`. En móvil estas acciones viven en la hoja de capas, bajo
// «Más»: una barra de iconos de 40 px no es tocable, y el pulgar no llega a
// la esquina superior derecha.
import { computed, ref } from 'vue'
import { useThemeState } from '../composables/useTheme'

withDefaults(defineProps<{
  /** oculta anotar y exportar donde no existen (vista de mosaico, plano demo) */
  showAnnotations?: boolean
  showExport?: boolean
  showFeedback?: boolean
  /** el plano demo no tiene servidor de push detrás */
  showAlerts?: boolean
  unreadFeedbackCount?: number
}>(), {
  showAnnotations: true,
  showExport: true,
  showFeedback: true,
  showAlerts: true,
  unreadFeedbackCount: 0,
})

const emit = defineEmits<{
  share: []
  export: []
  annotations: []
  prefs: []
  alerts: []
  feedback: []
}>()

const { t, locale, locales, setLocale } = useI18n()
// Rotulado en el idioma de DESTINO: quien lo busca no lee el actual.
const otherLocale = computed(() => locales.value.find(l => l.code !== locale.value))
const { pref: themePref, resolved } = useThemeState()

/**
 * El botón de tema alterna entre claro y oscuro EXPLÍCITOS, no entre
 * «automático» y lo demás: lo que el usuario quiere al pulsarlo es ver lo
 * otro ahora mismo. «Automático» sigue existiendo en preferencias.
 */
function toggleTheme() {
  themePref.value = resolved.value === 'dark' ? 'light' : 'dark'
}

const moreOpen = ref(false)

/** Cierra solo si el foco SALE del menú: `focusout` también burbujea al pasar
 * de una entrada a otra, y cerrar ahí hacía inalcanzable la segunda con Tab. */
function onMenuFocusout(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (!next || !(event.currentTarget as HTMLElement).contains(next)) moreOpen.value = false
}
</script>

<template>
  <div class="pointer-events-auto absolute right-5 top-5 z-30 hidden items-start gap-2 md:flex">
    <div class="flex h-11 items-center gap-0.5 rounded-lm-xl border border-lm-border bg-lm-surface px-1.5 shadow-lm-float">
      <LmIconButton
        :label="t('map.toolbar.share')"
        size="bar"
        data-testid="toolbar-share"
        class="h-9 w-9"
        @click="emit('share')"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3v12M8 7l4-4 4 4" /><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
        </svg>
      </LmIconButton>

      <LmIconButton
        v-if="showExport"
        :label="t('map.toolbar.export')"
        size="bar"
        data-testid="export-open"
        class="h-9 w-9"
        @click="emit('export')"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-5 4 4 2-2 5 5" />
        </svg>
      </LmIconButton>

      <LmIconButton
        v-if="showAnnotations"
        :label="t('map.toolbar.annotations')"
        size="bar"
        data-testid="annotations-open"
        class="h-9 w-9"
        @click="emit('annotations')"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </LmIconButton>

      <span class="mx-1 h-5 w-px bg-lm-border" aria-hidden="true" />

      <LmIconButton
        :label="resolved === 'dark' ? t('map.toolbar.themeLight') : t('map.toolbar.themeDark')"
        size="bar"
        data-testid="toolbar-theme"
        class="h-9 w-9"
        @click="toggleTheme"
      >
        <svg v-if="resolved === 'dark'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
        <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        </svg>
      </LmIconButton>

      <div class="relative">
        <LmIconButton
          :label="t('map.toolbar.more')"
          size="bar"
          data-testid="toolbar-more"
          class="h-9 w-9"
          :expanded="moreOpen"
          @click="moreOpen = !moreOpen"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
          </svg>
        </LmIconButton>
        <span
          v-if="showFeedback && unreadFeedbackCount > 0"
          data-testid="feedback-unread-badge"
          class="pointer-events-none absolute right-1 top-1 h-2 w-2 rounded-full bg-lm-alert-dot"
        />

        <!-- Menú simple, no un `<dialog>`: dos entradas, sin foco que atrapar.
             Se cierra al elegir y al salir con el puntero o el foco. -->
        <div
          v-if="moreOpen"
          data-testid="toolbar-more-menu"
          class="absolute right-0 top-11 w-56 overflow-hidden rounded-lm-md border border-lm-border bg-lm-surface py-1 shadow-lm-float"
          @focusout="onMenuFocusout"
        >
          <button
            type="button"
            data-testid="prefs-open"
            class="flex min-h-10 w-full items-center px-3 text-left text-lm-body-sm text-lm-text hover:bg-lm-surface-muted"
            @click="moreOpen = false; emit('prefs')"
          >
            {{ t('map.toolbar.prefs') }}
          </button>
          <button
            v-if="otherLocale"
            type="button"
            data-testid="locale-switch"
            :lang="otherLocale.code"
            class="flex min-h-10 w-full items-center px-3 text-left text-lm-body-sm text-lm-text hover:bg-lm-surface-muted"
            @click="moreOpen = false; setLocale(otherLocale.code)"
          >
            {{ otherLocale.name }}
          </button>
          <button
            v-if="showAlerts"
            type="button"
            data-testid="alerts-open"
            class="flex min-h-10 w-full items-center px-3 text-left text-lm-body-sm text-lm-text hover:bg-lm-surface-muted"
            @click="moreOpen = false; emit('alerts')"
          >
            {{ t('map.toolbar.alerts') }}
          </button>
          <button
            v-if="showFeedback"
            type="button"
            data-testid="menu-feedback-open"
            class="flex min-h-10 w-full items-center justify-between px-3 text-left text-lm-body-sm text-lm-text hover:bg-lm-surface-muted"
            @click="moreOpen = false; emit('feedback')"
          >
            <span>{{ t('map.toolbar.feedback') }}</span>
            <span v-if="unreadFeedbackCount > 0" class="h-2 w-2 rounded-full bg-lm-alert-dot" />
          </button>
        </div>
      </div>
    </div>

    <slot name="layers" />
  </div>
</template>
