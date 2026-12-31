<script setup lang="ts">
// Aviso fijo del plano demo (lamula-jobs): los productos salen de una reproducción propia del procesamiento de radar
// y no son del NWS. Va siempre visible —sin botón de cerrar— y no tapa controles: debajo de la marca en pantalla ancha, al borde inferior en móvil.
// Con `backHref`, al lado va el enlace de vuelta a la página del demo (casos preparados y «Mis trabajos»).
defineProps<{ backHref?: string | null }>()
const { t } = useI18n()
</script>

<template>
  <div class="pointer-events-none absolute inset-x-0 bottom-0.5 z-30 flex items-center justify-center gap-2 px-2 md:bottom-auto md:top-14 md:px-3">
    <p role="note" data-testid="not-official" class="max-w-md rounded-full border border-lm-late-border bg-lm-late-soft px-3 py-0.5 text-center text-[10px] font-medium leading-tight text-lm-late shadow-lm-float md:py-1 md:text-xs">
      {{ t('job.notOfficialBadge') }}
    </p>
    <a
      v-if="backHref"
      :href="backHref"
      data-testid="back-to-demo"
      class="pointer-events-auto shrink-0 rounded-full border border-lm-border bg-lm-surface px-3 py-0.5 text-[10px] font-medium leading-tight text-lm-text shadow-lm-float md:py-1 md:text-xs"
    >
      {{ t('job.backToDemo') }}
    </a>
  </div>
</template>
