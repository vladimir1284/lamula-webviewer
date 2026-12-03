// GET /robots.txt — dinámico para que la línea `Sitemap:` lleve el dominio
// del despliegue (NUXT_PUBLIC_I18N_BASE_URL), no uno horneado en build.
// Cloudflare antepone su bloque de "content signals" si está activo en la zona.
import { publicBase, renderRobots } from '../utils/seo'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'Cache-Control', 'public, max-age=86400')
  return renderRobots(publicBase(config.public.i18n?.baseUrl, getRequestURL(event).origin))
})
