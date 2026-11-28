import { z } from 'zod'
import { parseBody } from '../../dal/params'
import {
  ADMIN_SESSION_TTL_S,
  passwordMatches,
  resolveAdminSecrets,
  signSession,
} from '../../utils/admin-session'

const zLoginBody = z.object({
  password: z.string(),
})

export default defineEventHandler(async (event) => {
  const body = await parseBody(event, zLoginBody)
  const secrets = resolveAdminSecrets(useRuntimeConfig(event))

  if (!secrets) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Admin no configurado (faltan NUXT_ADMIN_PASSWORD y NUXT_ADMIN_SESSION_SECRET)',
    })
  }

  if (!passwordMatches(body.password, secrets.password)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Contraseña de administrador incorrecta',
    })
  }

  setCookie(event, 'admin_session', signSession(secrets.sessionSecret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: ADMIN_SESSION_TTL_S,
  })

  return { ok: true }
})
