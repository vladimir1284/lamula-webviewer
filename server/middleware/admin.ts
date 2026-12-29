import { resolveAdminSecrets, verifySession } from '../utils/admin-session'

export default defineEventHandler((event) => {
  const path = event.path

  // Un formulario o un `fetch` sin preflight desde otro subdominio llevaría la
  // cookie (SameSite=Lax mira el dominio registrable). JSON obliga al preflight,
  // y CORS no abre estas rutas.
  if (path.startsWith('/api/admin/') && !['GET', 'HEAD'].includes(event.method)
    && !getHeader(event, 'content-type')?.startsWith('application/json')) {
    throw createError({ statusCode: 415, statusMessage: 'Se espera application/json' })
  }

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
