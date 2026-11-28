import { createHash, createHmac, timingSafeEqual } from 'crypto'

/** Vigencia de la sesión del admin (misma ventana que el `maxAge` de la cookie). */
export const ADMIN_SESSION_TTL_S = 86400 * 7

const PREFIX = 'admin_'

export interface AdminSecrets {
  password: string
  sessionSecret: string
  /** true si alguna de las dos salió del `adminToken` legado. */
  legacy: boolean
}

/**
 * Resuelve password y clave HMAC. `adminToken` (legado) sirve de respaldo para
 * las dos, de modo que un despliegue que aún no migró sus secretos sigue
 * funcionando; el camino correcto es definir `adminPassword` y
 * `adminSessionSecret` por separado.
 */
export function resolveAdminSecrets(cfg: {
  adminPassword?: string
  adminSessionSecret?: string
  adminToken?: string
}): AdminSecrets | null {
  const password = cfg.adminPassword || cfg.adminToken || ''
  const sessionSecret = cfg.adminSessionSecret || cfg.adminToken || ''
  if (!password || !sessionSecret) return null
  return {
    password,
    sessionSecret,
    legacy: !cfg.adminPassword || !cfg.adminSessionSecret,
  }
}

function sha256(s: string): Buffer {
  return createHash('sha256').update(s).digest()
}

/** Comparación en tiempo constante: ambos lados a 32 bytes, sin filtrar la longitud. */
export function passwordMatches(given: string, expected: string): boolean {
  return timingSafeEqual(sha256(given), sha256(expected))
}

export function signSession(secret: string, nowMs: number = Date.now()): string {
  const payload = `${PREFIX}${nowMs}`
  const sig = createHmac('sha256', secret).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function verifySession(
  token: string | undefined,
  secret: string,
  nowMs: number = Date.now(),
  ttlS: number = ADMIN_SESSION_TTL_S,
): boolean {
  if (!token || !secret) return false
  const parts = token.split('.')
  if (parts.length !== 2) return false
  const [payload, sig] = parts as [string, string]

  const expected = createHmac('sha256', secret).update(payload).digest('hex')
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false

  if (!payload.startsWith(PREFIX)) return false
  const issuedMs = Number(payload.slice(PREFIX.length))
  if (!Number.isFinite(issuedMs)) return false
  const ageMs = nowMs - issuedMs
  // Futuro (reloj atrasado) o vencida: rechazar.
  return ageMs >= 0 && ageMs <= ttlS * 1000
}
