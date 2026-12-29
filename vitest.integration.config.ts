import { mergeConfig } from 'vitest/config'
import base from './vitest.config'

// Suite aparte: necesita un Postgres desechable (ver tests/integration/).
const config = mergeConfig(base, {
  test: { environment: 'node', setupFiles: [], fileParallelism: false },
})
// `mergeConfig` concatena arrays; aquí se quiere sustituir.
config.test!.include = ['tests/integration/**/*.spec.ts']
config.test!.setupFiles = []

export default config
