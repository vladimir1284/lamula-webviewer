import { resolveAdminSecrets, verifySession } from '../utils/admin-session'

export default defineEventHandler((event) => {
  const path = event.path

  if (path.startsWith('/api/admin/') && !path.startsWith('/api/admin/login')) {
    const secrets = resolveAdminSecrets(useRuntimeConfig(event))
    const sessionCookie = getCookie(event, 'admin_session')

    if (!secrets || !verifySession(sessionCookie, secrets.sessionSecret)) {
      throw createError({
        statusCode: 401,
        statusMessage: 'No autorizado - Sesión de administrador inválida',
      })
    }
  }
})
