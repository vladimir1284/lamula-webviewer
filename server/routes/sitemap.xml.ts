// GET /sitemap.xml — vista en vivo de cada radar×producto y de cada mosaico,
// en todos los idiomas (lógica en server/utils/seo.ts).
import { rasterProductDef } from '#shared/products'
import { useDal } from '../dal'
import { publicBase, renderSitemap, sitemapEntries } from '../utils/seo'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const base = publicBase(config.public.i18n?.baseUrl, getRequestURL(event).origin)

  // Si la base no responde, un sitemap con solo la portada antes que un 500:
  // un sitemap roto hace que el buscador lo descarte entero un tiempo.
  let input = { radars: [], rasterProducts: [], mosaicDomains: [] } as Parameters<typeof sitemapEntries>[0]
  try {
    const dal = useDal(event)
    const [radars, products, mosaicDomains] = await Promise.all([
      dal.listRadars(),
      dal.listProducts(),
      dal.listMosaicDomains().catch(() => []),
    ])
    input = {
      radars,
      // solo los que el viewer sabe pintar (catálogo de este repo)
      rasterProducts: products.filter(p => p.kind === 'raster' && rasterProductDef(p.code)).map(p => p.code),
      mosaicDomains,
    }
  }
  catch (err) {
    console.warn('[sitemap] DAL no disponible, sitemap mínimo:', (err as Error).message)
  }

  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setResponseHeader(event, 'Cache-Control', 'public, max-age=3600')
  return renderSitemap(base, sitemapEntries(input))
})
