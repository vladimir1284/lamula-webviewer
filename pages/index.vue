<script setup lang="ts">
// La raíz solo redirige al viewer: /{site}/{product} (vista live; el time
// resuelto se materializa allí con replace). Client-side porque las prefs
// de localStorage no existen en SSR. Prefs validadas contra el catálogo —
// una selección persistida que ya no existe (radar retirado, código
// reasignado) no debe romper la redirección.
import { computed, onMounted } from 'vue'
import { useSeoProduct } from '../composables/useSeoPage'
import { loadPrefs } from '../composables/useViewerPrefs'

const N0B = 153
const { t } = useI18n()
const localePath = useLocalePath()
const { data: radars, error: radarsError } = await useFetch('/api/radars')
const { data: products } = await useFetch('/api/products')
const { data: domains } = await useFetch('/api/mosaic/domains')

// SEO: la raíz es la puerta de entrada que indexan los buscadores, así que
// en SSR sirve texto real y enlaces a cada radar y mosaico (el usuario con
// JS sale redirigido en el acto). Los enlaces apuntan a N0B, el producto por
// defecto; el resto de combinaciones las descubre el sitemap.
const defaultProduct = computed(() => {
  const raster = products.value?.filter(p => p.kind === 'raster') ?? []
  return raster.some(p => p.code === N0B) ? N0B : raster[0]?.code
})
const seoProduct = useSeoProduct()
const defaultProductName = computed(() =>
  defaultProduct.value != null ? seoProduct(defaultProduct.value, products.value ?? []).name : '',
)

onMounted(() => {
  const rasterProducts = products.value?.filter(p => p.kind === 'raster') ?? []
  const prefs = loadPrefs()

  const site = radars.value?.some(r => r.site_id === prefs?.site)
    ? prefs!.site
    : radars.value?.[0]?.site_id

  const product = rasterProducts.some(p => p.code === prefs?.product)
    ? prefs!.product
    : rasterProducts.some(p => p.code === N0B)
      ? N0B
      : rasterProducts[0]?.code

  if (site && product != null) {
    navigateTo(localePath(`/${site}/${product}`), { replace: true })
  }
})
</script>

<template>
  <div class="flex h-screen flex-col bg-slate-900 text-slate-100">
    <header class="flex items-center gap-2.5 border-b border-slate-700 px-4 py-2">
      <AppLogo :size="22" class="text-teal-400" />
      <span class="text-lg font-bold">LAMULA WebViewer</span>
    </header>
    <main class="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 class="text-xl font-semibold">
        {{ t('seo.homeHeading') }}
      </h1>
      <p class="max-w-xl text-sm text-slate-300">
        {{ t('app.description') }}
      </p>
      <p
        v-if="radarsError"
        data-testid="radars-error"
        class="rounded bg-amber-900/40 p-3 text-sm text-amber-200"
      >
        D1 no disponible: {{ radarsError.statusMessage ?? radarsError.message }}
      </p>
      <p v-else class="text-sm text-slate-400">
        {{ t('common.loading') }}
      </p>
      <section class="sr-only" data-testid="seo-intro">
        <p>{{ t('seo.about') }}</p>
        <template v-if="defaultProduct != null && radars?.length">
          <h2>{{ t('seo.radarsHeading') }}</h2>
          <ul>
            <li v-for="r in radars" :key="r.site_id">
              <NuxtLink :to="localePath(`/${r.site_id}/${defaultProduct}`)" tabindex="-1">
                {{ t('seo.radarLink', { site: r.site_id, product: defaultProductName }) }}
              </NuxtLink>
            </li>
          </ul>
        </template>
        <template v-if="defaultProduct != null && domains?.length">
          <h2>{{ t('seo.mosaicsHeading') }}</h2>
          <ul>
            <li v-for="d in domains" :key="d.domain_id">
              <NuxtLink :to="localePath(`/mosaic/${d.domain_id}/${defaultProduct}`)" tabindex="-1">
                {{ t('seo.mosaicLink', { domain: d.name, sites: d.site_ids.join(', ') }) }}
              </NuxtLink>
            </li>
          </ul>
        </template>
      </section>
    </main>
  </div>
</template>
