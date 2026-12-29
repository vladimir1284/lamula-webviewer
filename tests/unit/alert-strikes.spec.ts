import { describe, expect, it, vi } from 'vitest'
import { strikesLoader } from '../../server/alerts/strikes'

const file = { site: 'BYX', bucket_start: '2026-07-11T03:00:00', bucket_s: 300, strikes: [[-81, 24, 5]] }

describe('strikesLoader', () => {
  it('lee la clave literal bajo la base y no repite la descarga', async () => {
    const fetchJson = vi.fn(async () => file)
    const load = strikesLoader('https://r2.test', fetchJson)
    expect(await load('pre/BYX/a.json')).toEqual([[-81, 24, 5]])
    await load('pre/BYX/a.json')
    expect(fetchJson.mock.calls).toEqual([['https://r2.test/pre/BYX/a.json']])
  })

  it('un fichero corrupto o un fallo de red lanzan y no se guardan', async () => {
    const fetchJson = vi.fn<(url: string) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('404'))
      .mockResolvedValueOnce({ ...file, strikes: [[-81, 24, 999]] })
      .mockResolvedValue(file)
    const load = strikesLoader('https://r2.test', fetchJson)
    await expect(load('a')).rejects.toThrow('404')
    await expect(load('a')).rejects.toThrow()
    expect(await load('a')).toHaveLength(1)
  })
})
