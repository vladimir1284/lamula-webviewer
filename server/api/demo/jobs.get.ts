// GET /api/demo/jobs — los trabajos del token de acceso de la cookie (jobs-api: los 100 últimos, del más nuevo al más
// viejo). Sin cookie válida responde 401: la página lo usa también para saber si hay sesión.
import { toDemoJob, type ApiJob } from '../../../utils/demo-jobs'

export default defineEventHandler(async (event) => {
  const jobs = await demoCall(event, '/v1/jobs') as ApiJob[]
  return jobs.map(toDemoJob)
})
