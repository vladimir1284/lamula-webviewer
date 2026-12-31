// Plano demo: la raíz sin cookie de job va a /demo en vez de enseñar «Falta el enlace del job».
// En el visor de producción y en el de casos no hay NUXT_JOBS_API_URL y esto no hace nada.
import { JOB_COOKIE } from '../dal/job-token'
import { demoRootRedirect } from '../utils/demo-root'

export default defineEventHandler((event) => {
  const target = demoRootRedirect(event.path, useRuntimeConfig(event).jobsApiUrl, getCookie(event, JOB_COOKIE))
  if (target) return sendRedirect(event, target, 302)
})
