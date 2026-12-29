<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
</script>

<template>
  <nav class="flex gap-4 text-xs">
    <NuxtLink
      v-for="page in ['feedback', 'alerts'] as const"
      :key="page"
      :to="localePath(`/admin/${page}`)"
      class="text-lm-text-muted hover:text-lm-text"
      active-class="!text-lm-accent font-semibold"
    >
      {{ t(`admin.nav.${page}`) }}
    </NuxtLink>
  </nav>
</template>
