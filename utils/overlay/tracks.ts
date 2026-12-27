// `trackChain` se mudó a `shared/overlay/tracks.ts` (decisión 64): el
// evaluador de alertas corre en servidor y `utils/` es auto-import de app, no
// alcanzable desde `server/`. Este reexport mantiene intactos los imports de
// cliente (`components/CellTable.vue`, `utils/map/phenomena-layer.ts`).
export type { TrackChain } from '#shared/overlay/tracks'
export { trackChain } from '#shared/overlay/tracks'
