import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearJobCache } from '~/server/dal/job-token'
import { demoRootTarget, hasLiveJob, rootLocale } from '~/server/utils/demo-root'

const JOB = 'lmr_abcdefghijklmnopqrstuvwx'

describe('Raíz del plano demo', () => {
  it('manda la raíz a /demo en cada idioma', () => {
    expect(demoRootTarget('/', 'es')).toBe('/demo')
    expect(demoRootTarget('/?x=1', 'es')).toBe('/demo')
    expect(demoRootTarget('/', 'en')).toBe('/en/demo')
    expect(demoRootTarget('/en', 'es')).toBe('/en/demo')
    expect(demoRootTarget('/en/', 'es')).toBe('/en/demo')
  })

  it('no toca otras rutas', () => {
    for (const p of ['/demo', '/AMX/153', '/j/lmr_x', '/api/radars', '/en/demo']) {
      expect(demoRootTarget(p, 'es')).toBeNull()
    }
  })

  it('el idioma sale de la cookie y, si no, del navegador', () => {
    expect(rootLocale('es', 'en-US,en;q=0.9')).toBe('es')
    expect(rootLocale('en', 'es-ES')).toBe('en')
    expect(rootLocale(undefined, 'en-US,en;q=0.9,es;q=0.8')).toBe('en')
    expect(rootLocale(undefined, 'en;q=0.5, es-MX;q=0.9')).toBe('es')
    expect(rootLocale(undefined, 'fr-FR,fr;q=0.9,en;q=0.5')).toBe('en')
    expect(rootLocale('basura', 'fr')).toBe('es')
    expect(rootLocale(undefined, undefined)).toBe('es')
  })
})

describe('job de la cookie', () => {
  beforeEach(clearJobCache)
  const opts = (status: number) => ({
    url: 'http://jobs-api:8000', key: 'k',
    fetchImpl: vi.fn(async () => ({ status, ok: status < 300, json: async () => ({ job_id: 'j1' }) })) as unknown as typeof fetch,
  })

  it('uno que existe deja que la raíz abra su radar', async () => {
    expect(await hasLiveJob(JOB, opts(200))).toBe(true)
  })

  it('uno caducado cuenta como sin job', async () => {
    expect(await hasLiveJob(JOB, opts(404))).toBe(false)
  })

  it('sin cookie o con basura no se pregunta a jobs-api', async () => {
    const o = opts(200)
    expect(await hasLiveJob(undefined, o)).toBe(false)
    expect(await hasLiveJob('x', o)).toBe(false)
    expect(o.fetchImpl).not.toHaveBeenCalled()
  })

  it('si jobs-api falla no se redirige', async () => {
    expect(await hasLiveJob(JOB, opts(500))).toBe(true)
  })
})
