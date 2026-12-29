import { describe, expect, it } from 'vitest'
import { publicBase, renderRobots, renderSitemap, sitemapEntries } from '../../server/utils/seo'

describe('sitemapEntries', () => {
  const input = {
    radars: [
      { site_id: 'AMX', last_seen_at: '2026-12-03T18:33:25' },
      { site_id: 'BYX', last_seen_at: null },
    ],
    rasterProducts: [153, 154],
    mosaicDomains: [{ domain_id: 'GULF' }],
  }

  it('portada + radar×producto + mosaico solo con productos compuestos', () => {
    expect(sitemapEntries(input).map(e => e.path)).toEqual([
      '/', '/privacy', '/AMX/153', '/AMX/154', '/BYX/153', '/BYX/154', '/mosaic/GULF/153',
    ])
  })

  it('lastmod del radar en UTC explícito, ausente si no hay last_seen_at', () => {
    const [, , amx, , byx] = sitemapEntries(input)
    expect(amx!.lastmod).toBe('2026-12-03T18:33:25Z')
    expect(byx!.lastmod).toBeUndefined()
  })

  it('sin N0B en el catálogo no lista mosaicos (página vacía)', () => {
    expect(sitemapEntries({ ...input, rasterProducts: [154] }).some(e => e.path.startsWith('/mosaic'))).toBe(false)
  })
})

describe('renderSitemap', () => {
  const xml = renderSitemap('https://x.test/', [{ path: '/' }, { path: '/AMX/153', lastmod: '2026-12-03T18:33:25Z' }])

  it('un <url> por ruta e idioma, español sin prefijo', () => {
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1])
    expect(locs).toEqual(['https://x.test/', 'https://x.test/en', 'https://x.test/AMX/153', 'https://x.test/en/AMX/153'])
  })

  it('alternos hreflang + x-default en cada <url>', () => {
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://x.test/en/AMX/153"/>')
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://x.test/AMX/153"/>')
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(4)
  })
})

describe('renderRobots', () => {
  it('no bloquea /api (Googlebot renderiza con JS) y declara el sitemap', () => {
    const txt = renderRobots('https://x.test')
    expect(txt).not.toMatch(/Disallow: .*\/api/)
    expect(txt).toContain('Disallow: /admin')
    expect(txt).toContain('Disallow: /en/j/')
    expect(txt).toContain('Sitemap: https://x.test/sitemap.xml')
  })
})

describe('publicBase', () => {
  it('prefiere el baseUrl configurado y cae al origen de la petición', () => {
    expect(publicBase('https://a.test/', 'http://localhost:3000')).toBe('https://a.test')
    expect(publicBase('', 'http://localhost:3000')).toBe('http://localhost:3000')
    expect(publicBase(undefined, 'http://localhost:3000')).toBe('http://localhost:3000')
  })
})
