// Validaciones de una regla que el esquema Zod no puede hacer solo.
//
// PURAS y sin `h3`: ni lanzan HTTP ni tocan la base. Las rutas traducen el
// resultado a un código. Mismo reparto que `server/utils/cors.ts` (política
// pura, testeable) y por el mismo motivo: `createError` es auto-import de
// Nitro y no existe en vitest, así que un helper que lo use solo se puede
// probar levantando un servidor.
import type { Radar } from '#shared/contract'

/** Los ids de `viewer.alert_rules` son BIGSERIAL: dígitos y nada más. */
const RULE_ID_RE = /^\d{1,19}$/

/** El id si es válido, null si no. */
export function parseRuleId(raw: string | undefined): string | null {
  return raw && RULE_ID_RE.test(raw) ? raw : null
}

/**
 * ¿Existe ese radar? Un `siteId` inexistente NUNCA dispararía, y el usuario no
 * tendría forma de saber por qué: una regla que calla se parece demasiado a
 * una regla que funciona y no ha tenido ocasión. Por eso se rechaza al crear
 * en vez de guardarla y dejar que falle en silencio para siempre.
 *
 * Sin `siteId` devuelve true: una regla de punto puede no acotarse a un radar.
 */
export function isKnownSite(siteId: string | null | undefined, radars: Radar[]): boolean {
  if (!siteId) return true
  return radars.some(r => r.site_id === siteId)
}
