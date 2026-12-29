// Sitemap y robots.txt (SEO). Puro: el handler pone los datos del DAL.
//
// Las URLs siguen `strategy: 'prefix_except_default'` de @nuxtjs/i18n
// (nuxt.config.ts): el español va sin prefijo y cada idioma extra bajo
// `/<code>`. Si se añade un idioma, se añade aquí.
export const SITEMAP_LOCALES = [
  { code: 'es', language: 'es-ES', prefix: '' },
  { code: 'en', language: 'en-US', prefix: '/en' },
] as const

/**
 * Productos que tiene el mosaico. El contrato no lo expone por dominio; hoy
 * el pipeline solo compone N0B (N0G nunca, D43) y el resto devuelve 404.
 * Listar uno sin datos metería en el índice una página vacía.
 */
export const MOSAIC_SITEMAP_PRODUCTS = [153] as const

export interface SitemapEntry {
  /** Ruta sin prefijo de idioma, empieza por `/`. */
  path: string
  /** ISO-8601; se omite si no se conoce. */
  lastmod?: string
}

export interface SitemapInput {
  radars: ReadonlyArray<{ site_id: string, last_seen_at: string | null }>
  /** Códigos de producto raster que el viewer sabe pintar. */
  rasterProducts: readonly number[]
  mosaicDomains: ReadonlyArray<{ domain_id: string }>
}

/** `YYYY-MM-DDTHH:MM:SS` sin zona (contrato) → UTC explícito. */
function toW3c(ts: string | null): string | undefined {
  if (!ts) return undefined
  return /[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`
}

export function sitemapEntries(input: SitemapInput): SitemapEntry[] {
  const entries: SitemapEntry[] = [{ path: '/' }, { path: '/privacy' }]
  for (const r of input.radars) {
    for (const code of input.rasterProducts) {
      entries.push({ path: `/${r.site_id}/${code}`, lastmod: toW3c(r.last_seen_at) })
    }
  }
  for (const d of input.mosaicDomains) {
    for (const code of MOSAIC_SITEMAP_PRODUCTS) {
      if (input.rasterProducts.includes(code)) entries.push({ path: `/mosaic/${d.domain_id}/${code}` })
    }
  }
  return entries
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function localized(base: string, prefix: string, path: string): string {
  // `/en` + `/` → `/en`, no `/en/` (así la emite @nuxtjs/i18n en hreflang)
  return base + (prefix && path === '/' ? prefix : prefix + path)
}

/** Un `<url>` por ruta e idioma, cada uno con sus alternos hreflang. */
export function renderSitemap(base: string, entries: readonly SitemapEntry[]): string {
  const root = base.replace(/\/$/, '')
  const urls: string[] = []
  for (const e of entries) {
    const alternates = SITEMAP_LOCALES.map(l =>
      `    <xhtml:link rel="alternate" hreflang="${l.code}" href="${xmlEscape(localized(root, l.prefix, e.path))}"/>`,
    )
    alternates.push(
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(localized(root, SITEMAP_LOCALES[0].prefix, e.path))}"/>`,
    )
    for (const l of SITEMAP_LOCALES) {
      urls.push([
        '  <url>',
        `    <loc>${xmlEscape(localized(root, l.prefix, e.path))}</loc>`,
        ...(e.lastmod ? [`    <lastmod>${xmlEscape(e.lastmod)}</lastmod>`] : []),
        ...alternates,
        '  </url>',
      ].join('\n'))
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/**
 * `/api/` NO se bloquea: Googlebot renderiza las páginas con JS y necesita
 * esas peticiones. `/admin` y `/j/` (enlaces con token de un job) no se
 * rastrean; `/demo` y `/j/` además llevan `noindex`.
 */
export function renderRobots(base: string): string {
  const root = base.replace(/\/$/, '')
  const disallow = ['/admin', '/j/']
  const lines = ['User-agent: *', 'Allow: /']
  for (const l of SITEMAP_LOCALES) {
    for (const p of disallow) lines.push(`Disallow: ${l.prefix}${p}`)
  }
  lines.push('', `Sitemap: ${root}/sitemap.xml`, '')
  return lines.join('\n')
}

/** Origen público: el `baseUrl` de i18n si está, si no el de la petición. */
export function publicBase(configured: unknown, requestOrigin: string): string {
  const base = typeof configured === 'string' ? configured.trim() : ''
  return (base || requestOrigin).replace(/\/$/, '')
}
