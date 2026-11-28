// Espaciados de los overlays de referencia (#21): anillos, radiales, retícula.
// Son prefs (no compartibles) pero viven en clave propia, no en `lamula:prefs`
// (ViewerPrefs v5): añadirlos allí obliga a subir a v6 + migración + contexto
// de la máquina para algo que ninguna máquina consume. El on/off sí va en la
// URL (`?layers=rings,radials,grid`). Solo cliente.
import { GRID_STEPS, RADIAL_STEPS, REFERENCE_DEFAULTS, RING_STEPS } from '../utils/map/reference-geometry'

export interface ReferenceSpacing {
  ringStep: number
  radialStep: number
  gridStep: number
}

const KEY = 'lamula:reference'

const pick = (allowed: readonly number[], v: unknown, fallback: number): number =>
  typeof v === 'number' && allowed.includes(v) ? v : fallback

export function normalizeSpacing(raw: unknown): ReferenceSpacing {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    ringStep: pick(RING_STEPS, o.ringStep, REFERENCE_DEFAULTS.ringStep),
    radialStep: pick(RADIAL_STEPS, o.radialStep, REFERENCE_DEFAULTS.radialStep),
    gridStep: pick(GRID_STEPS, o.gridStep, REFERENCE_DEFAULTS.gridStep),
  }
}

export function loadSpacing(): ReferenceSpacing {
  try {
    if (typeof localStorage === 'undefined') return normalizeSpacing(null)
    const raw = localStorage.getItem(KEY)
    return normalizeSpacing(raw ? JSON.parse(raw) : null)
  }
  catch {
    return normalizeSpacing(null)
  }
}

export function saveSpacing(patch: Partial<ReferenceSpacing>): ReferenceSpacing {
  const next = normalizeSpacing({ ...loadSpacing(), ...patch })
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  }
  catch {
    // cuota llena / modo privado: opcional
  }
  return next
}
