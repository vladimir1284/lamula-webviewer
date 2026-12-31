import { describe, expect, it } from 'vitest'
import { demoRootRedirect } from '~/server/utils/demo-root'

const API = 'http://jobs-api:8000'
const JOB = 'lmr_abcdefghijklmnopqrstuvwx'

describe('Raíz del plano demo', () => {
  it('sin cookie de job manda la raíz a /demo, en cada idioma', () => {
    expect(demoRootRedirect('/', API, undefined)).toBe('/demo')
    expect(demoRootRedirect('/?x=1', API, undefined)).toBe('/demo')
    expect(demoRootRedirect('/en', API, undefined)).toBe('/en/demo')
    expect(demoRootRedirect('/en/', API, undefined)).toBe('/en/demo')
  })

  it('con un job en la cookie deja que la raíz abra su radar', () => {
    expect(demoRootRedirect('/', API, JOB)).toBeNull()
  })

  it('una cookie basura cuenta como sin job', () => {
    expect(demoRootRedirect('/', API, 'x')).toBe('/demo')
  })

  it('no toca otras rutas', () => {
    for (const p of ['/demo', '/AMX/153', '/j/lmr_x', '/api/radars', '/en/demo']) {
      expect(demoRootRedirect(p, API, undefined)).toBeNull()
    }
  })

  it('fuera del demo (producción, casos) no hace nada', () => {
    expect(demoRootRedirect('/', '', undefined)).toBeNull()
    expect(demoRootRedirect('/', undefined, undefined)).toBeNull()
  })
})
