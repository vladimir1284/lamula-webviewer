// Lee de R2 las descargas de un cubo de rayos. El objeto es inmutable, así que
// se guarda en memoria: el motor relee la misma ventana en cada tick.
import type { LightningStrike } from '#shared/contract'
import { zLightningBucketFile } from '#shared/contract'

/** Todos los sitios durante una ventana caben de sobra. */
const MAX_CACHED = 200

async function fetchPublic(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

export function strikesLoader(
  baseUrl: string,
  fetchJson: (url: string) => Promise<unknown> = fetchPublic,
): (r2Key: string) => Promise<LightningStrike[]> {
  const cache = new Map<string, LightningStrike[]>()
  return async (r2Key) => {
    const known = cache.get(r2Key)
    if (known) return known
    const file = zLightningBucketFile.parse(await fetchJson(`${baseUrl}/${r2Key}`))
    const strikes = file.strikes as LightningStrike[]
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!)
    cache.set(r2Key, strikes)
    return strikes
  }
}
