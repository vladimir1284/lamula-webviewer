// Raíz del plano demo (lamula-jobs). La raíz del visor redirige al último radar visto, y en el demo los radares
// salen del job de la cookie: sin ella el DAL responde 401 «Falta el enlace del job» y la raíz muestra ese error.
// Sin job no hay nada que enseñar en el visor, así que la raíz manda a /demo (casos preparados y acceso).
import { validToken } from '../dal/job-token'

// `prefix_except_default` con `defaultLocale: 'es'`: la raíz es `/` en español y `/en` en inglés.
const ROOTS: Record<string, string> = { '/': '/demo', '/en': '/en/demo', '/en/': '/en/demo' }

/** Destino de la redirección, o `null` si no toca: fuera del demo, fuera de la raíz o con un job en la cookie. */
export function demoRootRedirect(path: string, jobsApiUrl: string | undefined, jobCookie: string | undefined): string | null {
  if (!jobsApiUrl) return null
  const target = ROOTS[path.split('?')[0] ?? '']
  if (!target) return null
  return validToken(jobCookie) ? null : target
}
