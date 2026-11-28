import { createHmac } from 'crypto'
import { describe, expect, it } from 'vitest'
import {
  ADMIN_SESSION_TTL_S,
  passwordMatches,
  resolveAdminSecrets,
  signSession,
  verifySession,
} from '../../server/utils/admin-session'

const T0 = 1_700_000_000_000

describe('verifySession', () => {
  it('acepta una sesión recién firmada', () => {
    expect(verifySession(signSession('k', T0), 'k', T0 + 1000)).toBe(true)
  })
  it('rechaza una sesión vencida (#15 punto 2)', () => {
    const t = signSession('k', T0)
    expect(verifySession(t, 'k', T0 + ADMIN_SESSION_TTL_S * 1000)).toBe(true)
    expect(verifySession(t, 'k', T0 + ADMIN_SESSION_TTL_S * 1000 + 1)).toBe(false)
  })
  it('rechaza una marca de tiempo futura', () => {
    expect(verifySession(signSession('k', T0 + 60_000), 'k', T0)).toBe(false)
  })
  it('rechaza clave distinta, firma alterada y formato roto', () => {
    const t = signSession('k', T0)
    expect(verifySession(t, 'otra', T0)).toBe(false)
    expect(verifySession(t.slice(0, -1) + '0', 'k', T0)).toBe(false)
    expect(verifySession('basura', 'k', T0)).toBe(false)
    expect(verifySession(undefined, 'k', T0)).toBe(false)
    expect(verifySession(t, '', T0)).toBe(false)
  })
  it('rechaza payload sin prefijo o timestamp no numérico aunque la firma cuadre', () => {
    for (const p of ['x_123', 'admin_abc']) {
      const sig = createHmac('sha256', 'k').update(p).digest('hex')
      expect(verifySession(`${p}.${sig}`, 'k', T0)).toBe(false)
    }
  })
})

describe('passwordMatches', () => {
  it('compara sin depender de la longitud', () => {
    expect(passwordMatches('abc', 'abc')).toBe(true)
    expect(passwordMatches('abc', 'abcd')).toBe(false)
    expect(passwordMatches('', 'abc')).toBe(false)
  })
})

describe('resolveAdminSecrets', () => {
  it('sin nada configurado devuelve null (login 503)', () => {
    expect(resolveAdminSecrets({})).toBeNull()
  })
  it('usa dos secretos separados y no marca legado', () => {
    expect(resolveAdminSecrets({ adminPassword: 'p', adminSessionSecret: 's' })).toEqual({
      password: 'p',
      sessionSecret: 's',
      legacy: false,
    })
  })
  it('adminToken legado cubre lo que falte', () => {
    expect(resolveAdminSecrets({ adminToken: 't' })).toEqual({
      password: 't',
      sessionSecret: 't',
      legacy: true,
    })
    expect(resolveAdminSecrets({ adminPassword: 'p', adminToken: 't' })?.sessionSecret).toBe('t')
  })
})
