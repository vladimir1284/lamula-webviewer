// Plano demo: la raíz sin un job vivo va a /demo en vez de enseñar «Falta el enlace del job».
// En el visor de producción y en el de casos no hay NUXT_JOBS_API_URL y esto no hace nada.
import { JOB_COOKIE } from '../dal/job-token'
import { demoRootTarget, hasLiveJob, rootLocale } from '../utils/demo-root'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  if (!config.jobsApiUrl) return
  const target = demoRootTarget(event.path, rootLocale(getCookie(event, 'lamula_i18n'), getRequestHeader(event, 'accept-language')))
  if (!target) return
  if (await hasLiveJob(getCookie(event, JOB_COOKIE), { url: config.jobsApiUrl, key: config.jobsInternalKey })) return
  // Depende de las cookies y del idioma del visitante.
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return sendRedirect(event, target, 302)
})
