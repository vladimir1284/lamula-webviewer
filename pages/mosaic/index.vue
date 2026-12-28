<script setup lang="ts">
// Raíz de /mosaic: redirige a /mosaic/{domain}/{product} (vista live) —
// mismo patrón que pages/index.vue, sin prefs persistidas todavía (D43/P4
// recorta localStorage de esta vista, ver machines/mosaic-viewer.ts).
import { onMounted } from 'vue'

const { t } = useI18n()
const localePath = useLocalePath()

const N0B = 153
const { data: domains, error: domainsError } = await useFetch('/api/mosaic/domains')
const { data: products } = await useFetch('/api/products')

onMounted(() => {
  const rasterProducts = products.value?.filter(p => p.kind === 'raster') ?? []
  const domain = domains.value?.[0]?.domain_id
  const product = rasterProducts.some(p => p.code === N0B) ? N0B : rasterProducts[0]?.code

  if (domain && product != null) {
    navigateTo(localePath(`/mosaic/${domain}/${product}`), { replace: true })
  }
})
</script>

<template>
  <div class="lm-screen flex flex-col bg-lm-surface text-lm-text">
    <header class="flex items-center gap-2.5 border-b border-lm-border px-4 py-2">
      <AppLogo :size="22" />
      <h1 class="text-lg font-bold">LAMULA Mosaico</h1>
    </header>
    <main class="flex flex-1 items-center justify-center">
      <p
        v-if="domainsError"
        data-testid="mosaic-domains-error"
        class="rounded-lm-sm bg-lm-late-soft p-3 text-sm text-lm-late"
      >
        {{ t('status.domainsUnavailable', { detail: domainsError.statusMessage ?? domainsError.message }) }}
      </p>
      <p v-else class="text-sm text-lm-text-muted">{{ t('common.loading') }}</p>
    </main>
  </div>
</template>
