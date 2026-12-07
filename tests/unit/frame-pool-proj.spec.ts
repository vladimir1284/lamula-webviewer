// El pool resuelve la proyección POR FRAME (P4.1): el radar único pasa un
// string (AEQD:<site>, una sola malla para toda la serie) y el mosaico una
// función, porque la geometría es por fila y una ventana puede cruzar un
// recálculo de dominio (D43).
//
// Se mockean la caché de COGs y las clases de OL: lo que se prueba es qué
// `projection` recibe cada fuente, no el render.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sources: { projection: string }[] = []

vi.mock('../../utils/map/cog-cache', () => ({
  getCogBlob: vi.fn(async () => new Blob([new Uint8Array([1])])),
}))

vi.mock('ol/source/GeoTIFF', () => ({
  default: class {
    projection: string
    constructor(options: { projection: string }) {
      this.projection = options.projection
      sources.push(this)
    }

    on() {}
    getState() { return 'ready' }
  },
}))

vi.mock('ol/layer/WebGLTile', () => ({
  default: class {
    constructor(public options: unknown) {}
    setVisible() {}
    setOpacity() {}
    setStyle() {}
    getRenderer() { return undefined }
    dispose() {}
  },
}))

const { FramePool } = await import('../../utils/map/frame-pool')

const fakeMap = { on() {}, un() {}, addLayer() {}, removeLayer() {} } as never
const style = {} as never

interface MosaicLike { r2_key: string, cog_url: string | null, proj4: string }
const frame = (n: number, proj4: string): MosaicLike => ({
  r2_key: `mosaic/GULF/N0B/${n}.tif`,
  cog_url: `https://r2.example/mosaic/GULF/N0B/${n}.tif`,
  proj4,
})

/** el prefetch es asíncrono: dar vueltas de microtask hasta que se asiente */
async function settle() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

describe('FramePool — proyección', () => {
  beforeEach(() => {
    sources.length = 0
  })

  it('aplica el mismo código a toda la serie cuando es un string', async () => {
    const pool = new FramePool<MosaicLike>(fakeMap, 'AEQD:AMX', style, {
      onFrameReady: () => {},
      onFrameError: () => {},
    })
    pool.setFrames([frame(1, '+proj=aeqd +lat_0=25'), frame(2, '+proj=aeqd +lat_0=26')])
    await settle()

    expect(sources).toHaveLength(2)
    expect(sources.map(s => s.projection)).toEqual(['AEQD:AMX', 'AEQD:AMX'])
  })

  it('resuelve por frame cuando es una función: dos proj4 en la misma ventana', async () => {
    const pool = new FramePool<MosaicLike>(fakeMap, f => `PROJ:${f.proj4}`, style, {
      onFrameReady: () => {},
      onFrameError: () => {},
    })
    pool.setFrames([frame(1, '+proj=aeqd +lat_0=25'), frame(2, '+proj=aeqd +lat_0=26')])
    await settle()

    expect(sources.map(s => s.projection).sort()).toEqual([
      'PROJ:+proj=aeqd +lat_0=25',
      'PROJ:+proj=aeqd +lat_0=26',
    ])
  })

  it('marca error sin fetch cuando el frame no trae cog_url', async () => {
    const errors: number[] = []
    const pool = new FramePool<MosaicLike>(fakeMap, 'AEQD:AMX', style, {
      onFrameReady: () => {},
      onFrameError: i => errors.push(i),
    })
    pool.setFrames([{ r2_key: 'sin-url.tif', cog_url: null, proj4: '+proj=aeqd' }])
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(errors).toEqual([0])
    expect(sources).toHaveLength(0)
    expect(pool.isSettled(0)).toBe(true)
  })
})
