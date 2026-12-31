// Raíz del plano demo (lamula-jobs). La raíz del visor redirige al último radar visto, y en el demo los radares
// salen del job de la cookie: sin ella el DAL responde 401 «Falta el enlace del job» y la raíz muestra ese error.
// Sin job no hay nada que enseñar en el visor, así que la raíz manda a /demo (casos preparados y acceso).
import { resolveJob, validToken, type JobResolverOptions } from '../dal/job-token'

/** Idioma del visitante para `/`: la cookie de i18n y, si no, `Accept-Language`. La detección de @nuxtjs/i18n corre al
 *  renderizar y solo en la raíz (`redirectOn: 'root'`): esta redirección sale antes y sin esto se perdería. */
export function rootLocale(cookie: string | undefined, acceptLanguage: string | undefined): 'es' | 'en' {
  if (cookie === 'es' || cookie === 'en') return cookie
  const ranked = (acceptLanguage ?? '').split(',').map((part) => {
    const [tag = '', ...params] = part.trim().toLowerCase().split(';')
    const q = params.map(p => p.trim()).find(p => p.startsWith('q='))
    return { lang: tag.split('-')[0], q: q ? Number(q.slice(2)) || 0 : 1 }
  }).filter(l => l.q > 0).sort((a, b) => b.q - a.q)
  return ranked.find(l => l.lang === 'es' || l.lang === 'en')?.lang === 'en' ? 'en' : 'es'
}

/** Página del demo que corresponde a una raíz (`prefix_except_default`, `defaultLocale: 'es'`), o `null` si no es raíz. */
export function demoRootTarget(path: string, locale: 'es' | 'en'): string | null {
  const pathname = path.split('?')[0]
  if (pathname === '/') return locale === 'en' ? '/en/demo' : '/demo'
  return pathname === '/en' || pathname === '/en/' ? '/en/demo' : null
}

/** ¿La cookie apunta a un job que existe? Uno caducado o cancelado cuenta como no tener ninguno. Si `jobs-api` no
 *  responde se da por bueno: no se sabe, y el visor ya enseña ese fallo. */
export async function hasLiveJob(jobCookie: string | undefined, opts: JobResolverOptions): Promise<boolean> {
  if (!validToken(jobCookie)) return false
  try { return await resolveJob(jobCookie, opts) !== null }
  catch { return true }
}
