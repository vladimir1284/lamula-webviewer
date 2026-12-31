// Lista «Mis trabajos» del plano demo. Lo que devuelve jobs-api (`GET /v1/jobs`) y lo que llega a la página: el enlace
// de resultado solo viaja si el job se puede abrir; uno fallido, cancelado o caducado no tiene nada que enseñar.

export interface ApiJob {
  id: string
  state: string
  icao: string
  n_volumes: number
  vol_from: string
  vol_to: string
  created_at: string
  expires_at: string | null
  result_token: string
}

export interface DemoJob {
  id: string
  state: string
  icao: string
  n_volumes: number
  vol_from: string
  vol_to: string
  created_at: string
  expires_at: string | null
  /** `null` si el job no se puede abrir. */
  result_token: string | null
}

const OPENABLE = new Set(['queued', 'claimed', 'ingesting', 'ready'])

export function toDemoJob(j: ApiJob): DemoJob {
  return {
    id: j.id,
    state: j.state,
    icao: j.icao,
    n_volumes: j.n_volumes,
    vol_from: j.vol_from,
    vol_to: j.vol_to,
    created_at: j.created_at,
    expires_at: j.expires_at,
    result_token: OPENABLE.has(j.state) ? j.result_token : null,
  }
}

/** Clave i18n del estado: los internos de la cola se agrupan en lo que le importa a quien espera. */
export function stateKey(state: string): string {
  if (state === 'queued' || state === 'claimed' || state === 'creating') return 'job.myState_queued'
  if (state === 'ingesting') return 'job.myState_running'
  if (state === 'ready' || state === 'failed' || state === 'cancelled' || state === 'expired') return `job.myState_${state}`
  return 'job.myState_running'
}
