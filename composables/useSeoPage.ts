import { computed, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { rasterProductDef } from '#shared/products'
import { useProductLabel } from './useProductLabel'

export interface SeoPage {
  /** `<title>` completo (con la marca). */
  title: string
  description: string
  /**
   * Ruta canónica SIN prefijo de idioma (`/AMX/153`). Se localiza aquí.
   * Las vistas con instante en el path (`/AMX/153/20261009T235451`) pasan la
   * ruta sin el instante: cada volumen es efímero y no debe competir en el
   * índice con la vista en vivo del mismo radar+producto.
   */
  path: string
}

/**
 * Título, descripción, canonical, og:url y hreflang de una página concreta.
 *
 * Pisa lo que pone `app.vue` (defaults de la app + `useLocaleHead`): unhead
 * deduplica `<title>`, `meta[name|property]`, `link[rel=canonical]` y
 * `link[rel=alternate][hreflang]`, y gana la entrada registrada después — la
 * de la página. Se reimplementa el canonical/hreflang en vez de usar el de
 * @nuxtjs/i18n porque aquél sale de la ruta ACTUAL (con instante) y no hay
 * forma de pasarle otra.
 *
 * Sin `baseUrl` (NUXT_PUBLIC_I18N_BASE_URL) no se emiten canonical ni
 * hreflang: una URL relativa ahí es peor que ninguna.
 */
export function useSeoPage(input: MaybeRefOrGetter<SeoPage | null>) {
  const { locales, defaultLocale } = useI18n()
  const localePath = useLocalePath()
  const baseUrl = String(useRuntimeConfig().public.i18n?.baseUrl ?? '').replace(/\/$/, '')

  const head = computed(() => {
    const page = toValue(input)
    if (!page) return {}

    const meta = [
      { name: 'description', content: page.description },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { name: 'twitter:title', content: page.title },
      { name: 'twitter:description', content: page.description },
    ]
    const link: Array<Record<string, string>> = []

    if (baseUrl) {
      const canonical = baseUrl + localePath(page.path)
      meta.push({ property: 'og:url', content: canonical })
      link.push({ rel: 'canonical', href: canonical })
      for (const l of locales.value) {
        const href = baseUrl + localePath(page.path, l.code)
        link.push({ rel: 'alternate', hreflang: l.code, href })
        if (l.language) link.push({ rel: 'alternate', hreflang: l.language, href })
      }
      link.push({ rel: 'alternate', hreflang: 'x-default', href: baseUrl + localePath(page.path, defaultLocale) })
    }

    return { title: page.title, meta, link }
  })

  useHead(head)
}

/**
 * Nombre traducido de un producto raster y su párrafo divulgativo
 * (`seo.products.<MNEMONIC>`). Producto desconocido para el catálogo: el
 * mnemónico del feed (o el código) y sin párrafo — nunca la clave cruda.
 */
export function useSeoProduct() {
  const { t, te } = useI18n()
  const productLabel = useProductLabel()

  return (code: number, feed: ReadonlyArray<{ code: number, mnemonic: string }> = []) => {
    const def = rasterProductDef(code)
    const mnemonic = def?.mnemonic ?? feed.find(p => p.code === code)?.mnemonic ?? String(code)
    const aboutKey = `seo.products.${mnemonic}`
    return {
      name: productLabel(def, mnemonic),
      about: te(aboutKey) ? t(aboutKey) : '',
    }
  }
}
