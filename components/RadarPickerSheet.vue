<script setup lang="ts">
// Hoja «Cambiar radar» (D62). Sustituye a los dos `<select>` que vivían
// detrás del chip de identidad: en un móvil, un desplegable nativo con una
// docena de códigos de cuatro letras no se busca, se sufre.
//
// Tres secciones: recientes (los últimos tres que el usuario abrió),
// mosaicos y el catálogo completo, cada radar con su estado de frescura
// calculado de `last_seen_at` — así se ve de un vistazo cuál está publicando.
// Debajo, el producto, que antes era el segundo `<select>`.
//
// **Nombres de ciudad**: los mockups dicen «AMX · Miami, FL», pero el
// contrato no trae nombres (pendiente desde D59) y escribirlos a mano
// rompería la regla de ser radar-agnóstico. Se muestra el código y, cuando
// el pipeline los publique, el hueco ya está: `label` de cada fila.
import { computed, ref, watch } from 'vue'
import type { MosaicDomain, Product, Radar } from '#shared/contract'
import type { RasterProductDef } from '#shared/products'
import { rasterProductDef } from '#shared/products'
import { minutesSince } from '../utils/freshness'
import { searchRadars } from '../utils/radar-search'

const props = defineProps<{
  open: boolean
  radars: Radar[]
  site: string
  rasterProducts: Product[]
  product: number
  /** dominios de mosaico; vacío si el catálogo no está disponible */
  domains?: MosaicDomain[]
  /** códigos de los radares abiertos recientemente, el más reciente primero */
  recent?: string[]
  /** ruta del mosaico al que pertenece el radar actual, si hay alguno */
  mosaicPath?: string | null
  /** dominio que se está viendo, cuando la hoja se abre DESDE el mosaico */
  currentDomain?: string | null
}>()

const emit = defineEmits<{
  close: []
  selectSite: [site: string]
  selectProduct: [code: number]
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const productLabel = useProductLabel()

const query = ref('')
// Entrar en el buscador alarga la lista y deja solo radares debajo. No se
// deshace al perder el foco: el toque sobre una fila lo quita del buscador, y
// encoger la lista en ese momento movería la fila antes de completar el toque.
const searching = ref(false)

// Al cerrar se limpia la búsqueda: reabrir con el filtro de la vez pasada
// escondería radares sin que se vea por qué.
watch(() => props.open, (open) => {
  if (open) return
  query.value = ''
  searching.value = false
})

const filtered = computed(() => searchRadars(props.radars, query.value))

// ── Alto de la lista ─────────────────────────────────────────────────────
// En reposo, tres radares y el cuarto asomando difuminado; buscando, hasta
// diez. Ese trozo de fila de más es lo que dice que la lista sigue.
const ROW_REM = 3.5
const visibleRows = computed(() => (searching.value ? 10 : 3))
const clipped = computed(() => filtered.value.length > visibleRows.value)
const listStyle = computed(() =>
  clipped.value ? { maxHeight: `${(visibleRows.value + 0.75) * ROW_REM}rem` } : undefined)

const list = ref<HTMLElement>()
const atEnd = ref(false)
function onListScroll() {
  const el = list.value
  if (el) atEnd.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
}
// Otro filtro es otra lista: se empieza por la mejor coincidencia.
watch([query, searching], () => {
  if (list.value) list.value.scrollTop = 0
  atEnd.value = false
})

/** Estado de frescura de cada radar, del mismo umbral que FreshnessBadge. */
function freshness(radar: Radar): { state: 'live' | 'late', minutes: number } {
  const minutes = minutesSince(radar.last_seen_at)
  return { state: minutes > 30 ? 'late' : 'live', minutes }
}

function hours(minutes: number): number {
  return Math.max(1, Math.round(minutes / 60))
}

const recentRadars = computed(() =>
  (props.recent ?? [])
    .map(id => props.radars.find(r => r.site_id === id))
    .filter((r): r is Radar => !!r)
    .slice(0, 3),
)

const productDefs = computed(() =>
  props.rasterProducts.map(p => ({
    code: p.code,
    mnemonic: p.mnemonic,
    def: rasterProductDef(p.code) as RasterProductDef | null,
  })),
)

function choose(site: string) {
  emit('selectSite', site)
  emit('close')
}

function chooseProduct(code: number) {
  emit('selectProduct', code)
  emit('close')
}
</script>

<template>
  <LmSheet
    :open="open"
    testid="radar-picker"
    height="full"
    side="left"
    width="24rem"
    :title="t('chip.picker.title')"
    :close-label="t('common.close')"
    @close="emit('close')"
  >
    <label class="relative block">
      <span class="sr-only">{{ t('chip.picker.searchLabel') }}</span>
      <svg
        class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lm-icon-subtle"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" stroke-linecap="round" />
      </svg>
      <input
        v-model="query"
        type="search"
        data-testid="radar-search"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        :placeholder="t('chip.picker.searchPlaceholder')"
        class="h-12 w-full rounded-lm-md border border-lm-border bg-lm-surface-muted pl-9 pr-3 text-lm-body text-lm-text placeholder:text-lm-text-muted"
        @focus="searching = true"
      >
    </label>

    <template v-if="recentRadars.length > 0 && !searching">
      <h3 class="mt-4 text-lm-caption uppercase tracking-wide text-lm-text-muted">
        {{ t('chip.picker.recent') }}
      </h3>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <button
          v-for="r in recentRadars"
          :key="r.site_id"
          type="button"
          :data-testid="`radar-recent-${r.site_id}`"
          class="flex min-h-lm-touch flex-col items-start rounded-lm-md border px-3 py-2 text-left"
          :class="r.site_id === site
            ? 'border-[1.5px] border-lm-accent bg-lm-accent-soft'
            : 'border-lm-border bg-lm-surface-muted'"
          @click="choose(r.site_id)"
        >
          <span class="text-lm-body font-semibold text-lm-text">{{ r.site_id }}</span>
          <span v-if="r.site_id === site" class="text-lm-caption text-lm-accent">
            {{ t('chip.picker.viewing') }}
          </span>
          <span v-else class="text-lm-caption text-lm-text-muted">{{ r.icao ?? '' }}</span>
        </button>
      </div>
    </template>

    <template v-if="domains && domains.length > 0 && !searching">
      <h3 class="mt-4 text-lm-caption uppercase tracking-wide text-lm-text-muted">
        {{ t('chip.picker.mosaics') }}
      </h3>
      <div class="mt-2 flex flex-col gap-2">
        <NuxtLink
          v-for="d in domains"
          :key="d.domain_id"
          :data-testid="`mosaic-option-${d.domain_id}`"
          :to="localePath(`/mosaic/${d.domain_id}/${product}`)"
          class="flex min-h-lm-touch flex-col justify-center rounded-lm-md border px-3 py-2"
          :class="d.domain_id === currentDomain
            ? 'border-[1.5px] border-lm-accent bg-lm-accent-soft'
            : 'border-lm-border bg-lm-surface-muted'"
          @click="emit('close')"
        >
          <span class="text-lm-body font-semibold text-lm-text">{{ d.name }}</span>
          <span class="text-lm-caption text-lm-text-muted">
            {{ t('chip.picker.combined', { n: d.site_ids.length }, d.site_ids.length) }}
          </span>
        </NuxtLink>
      </div>
    </template>

    <h3 class="mt-4 text-lm-caption uppercase tracking-wide text-lm-text-muted">
      {{ t('chip.picker.allRadars', { n: filtered.length }) }}
    </h3>
    <p v-if="filtered.length === 0" data-testid="radar-list-empty" role="status" class="mt-2 text-lm-body-sm text-lm-text-muted">
      {{ t('chip.picker.noMatches', { query: query.trim() }) }}
    </p>
    <ul
      v-else
      ref="list"
      data-testid="radar-list"
      class="mt-1 overflow-y-auto"
      :class="{ 'radar-list-fade': clipped && !atEnd }"
      :style="listStyle"
      @scroll.passive="onListScroll"
    >
      <li v-for="r in filtered" :key="r.site_id" class="border-b border-lm-surface-muted last:border-0">
        <button
          type="button"
          :data-testid="`radar-option-${r.site_id}`"
          :aria-current="r.site_id === site"
          class="flex min-h-[3.5rem] w-full items-center gap-3 py-2 text-left"
          @click="choose(r.site_id)"
        >
          <span
            class="grid h-[30px] w-[46px] shrink-0 place-items-center rounded-lm-sm text-lm-label font-bold"
            :class="r.site_id === site ? 'bg-lm-accent text-lm-on-accent' : 'bg-lm-surface-muted text-lm-text'"
          >{{ r.site_id }}</span>
          <span class="min-w-0 flex-1 truncate text-lm-body text-lm-text">{{ r.icao ?? r.site_id }}</span>
          <span
            class="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-lm-caption"
            :class="freshness(r).state === 'live' ? 'text-lm-live' : 'text-lm-late'"
          >
            <span
              aria-hidden="true"
              class="h-1.5 w-1.5 rounded-full"
              :class="freshness(r).state === 'live' ? 'bg-lm-live-dot' : 'bg-lm-late-dot'"
            />
            <template v-if="freshness(r).state === 'live'">
              {{ t('common.freshness.min', { n: freshness(r).minutes }, Math.abs(freshness(r).minutes)) }}
            </template>
            <template v-else>
              {{ t('chip.picker.late', { n: hours(freshness(r).minutes) }, hours(freshness(r).minutes)) }}
            </template>
          </span>
        </button>
      </li>
    </ul>

    <h3 class="mt-4 text-lm-caption uppercase tracking-wide text-lm-text-muted">
      {{ t('chip.productLabel') }}
    </h3>
    <div class="mb-2 mt-2 flex flex-wrap gap-2">
      <LmToggleChip
        v-for="p in productDefs"
        :key="p.code"
        :data-testid="`product-option-${p.code}`"
        :pressed="p.code === product"
        @toggle="chooseProduct(p.code)"
      >
        {{ productLabel(p.def, p.mnemonic) }}
      </LmToggleChip>
    </div>
  </LmSheet>
</template>

<style scoped>
.radar-list-fade {
  mask-image: linear-gradient(to bottom, black calc(100% - 2.25rem), transparent);
}
</style>
