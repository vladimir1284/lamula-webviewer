import { describe, expect, it } from 'vitest'
import { stateKey, toDemoJob, type ApiJob } from '~/utils/demo-jobs'

const base: ApiJob = {
  id: '01mb1hjnhhx9sxwgcakenhnb63',
  state: 'ready',
  icao: 'KABR',
  n_volumes: 4,
  vol_from: '2026-12-25T15:32:43Z',
  vol_to: '2026-12-25T15:53:15Z',
  created_at: '2026-12-29T18:39:07Z',
  expires_at: '2027-01-05T18:39:07Z',
  result_token: 'lmr_abcdefghijklmnopqrstuvwx',
}

describe('Mis trabajos del plano demo', () => {
  it('el enlace de resultado solo viaja si el job se puede abrir', () => {
    for (const s of ['queued', 'claimed', 'ingesting', 'ready']) {
      expect(toDemoJob({ ...base, state: s }).result_token).toBe(base.result_token)
    }
    for (const s of ['failed', 'cancelled', 'expired', 'creating']) {
      expect(toDemoJob({ ...base, state: s }).result_token).toBeNull()
    }
  })

  it('no deja pasar campos que la página no usa', () => {
    const extra = { ...base, error: 'traza interna', cancel_requested: false } as ApiJob
    expect(Object.keys(toDemoJob(extra))).not.toContain('error')
  })

  it('agrupa los estados de la cola en los que entiende quien espera', () => {
    expect(stateKey('claimed')).toBe('job.myState_queued')
    expect(stateKey('ingesting')).toBe('job.myState_running')
    expect(stateKey('ready')).toBe('job.myState_ready')
    expect(stateKey('failed')).toBe('job.myState_failed')
  })
})
