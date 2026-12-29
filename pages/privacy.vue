<script setup lang="ts">
// Política de privacidad (D64, A3). Google Play exige una URL pública. Dice lo
// que el código guarda DE VERDAD: si cambia una tabla de `viewer.*` o se añade
// un servicio externo, cambia aquí y en docs/privacidad-play.md.
const { t } = useI18n()
const localePath = useLocalePath()
const contact = String(useRuntimeConfig().public.contactEmail ?? '')

useSeoPage(() => ({
  title: `${t('privacy.title')} · LAMULA`,
  description: t('privacy.description'),
  path: '/privacy',
}))

const SECTIONS = ['alerts', 'location', 'feedback', 'device', 'third', 'logs', 'retention', 'contact'] as const
</script>

<template>
  <main class="min-h-screen bg-lm-canvas p-4 text-lm-text">
    <article class="mx-auto max-w-2xl space-y-6 py-6 leading-relaxed">
      <NuxtLink :to="localePath('/')" class="text-lm-accent underline">{{ t('privacy.back') }}</NuxtLink>
      <header class="space-y-2">
        <h1 class="text-2xl font-bold">{{ t('privacy.title') }}</h1>
        <p class="text-lm-text-muted">{{ t('privacy.updated') }}</p>
        <p>{{ t('privacy.intro') }}</p>
      </header>
      <section v-for="s in SECTIONS" :key="s" class="space-y-1">
        <h2 class="text-lg font-bold">{{ t(`privacy.s.${s}.h`) }}</h2>
        <p>{{ t(`privacy.s.${s}.p`) }}</p>
        <p v-if="s === 'contact'">
          <a v-if="contact" :href="`mailto:${contact}`" class="text-lm-accent underline">{{ contact }}</a>
          <template v-else>{{ t('privacy.viaFeedback') }}</template>
        </p>
      </section>
      <p class="font-semibold">{{ t('privacy.emergency') }}</p>
    </article>
  </main>
</template>
