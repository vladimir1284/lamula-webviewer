// Horas de silencio. Puro y con el reloj inyectado: sin esto los tests
// dependerían de la hora a la que se ejecutan.
import type { AlertRule, AlertTrigger, QuietHours } from '../contract'

/**
 * Minutos transcurridos del día en una zona IANA. Se usa `Intl` y no una
 * resta de offsets porque el horario de verano cambia el offset dos veces al
 * año y una regla «de 22:00 a 07:00» tiene que seguir significando eso.
 *
 * Una zona inválida haría lanzar a `Intl`; se cae a UTC en vez de tumbar el
 * tick del evaluador por una cadena mal escrita en una regla.
 */
export function minutesOfDay(instant: Date, tz: string): number {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(instant)
  }
  catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(instant)
  }

  const hour = Number(parts.find(p => p.type === 'hour')?.value ?? '0')
  const minute = Number(parts.find(p => p.type === 'minute')?.value ?? '0')
  // `hour12: false` puede dar «24» a medianoche en algunos entornos.
  return (hour % 24) * 60 + minute
}

/**
 * ¿Está el instante dentro del intervalo de silencio?
 *
 * `from > to` significa que el intervalo CRUZA la medianoche (22:00 → 07:00),
 * que es el caso normal, no un error. Los dos extremos se incluyen.
 */
export function inQuietHours(quiet: QuietHours | null | undefined, instant: Date): boolean {
  if (!quiet) return false

  const { fromMinute, toMinute } = quiet
  // Intervalo degenerado: silencio permanente sería una regla apagada, así que
  // se interpreta como «sin silencio» y la regla sigue avisando.
  if (fromMinute === toMinute) return false

  const now = minutesOfDay(instant, quiet.tz)
  return fromMinute < toMinute
    ? now >= fromMinute && now <= toMinute
    : now >= fromMinute || now <= toMinute
}

/** ¿Calla la regla este disparador ahora mismo? */
export function isSilenced(
  rule: Pick<AlertRule, 'quietHours' | 'triggers'>,
  trigger: AlertTrigger,
  instant: Date,
): boolean {
  if (trigger === 'tvs' && rule.triggers.tvs.ignoreQuiet) return false
  return inQuietHours(rule.quietHours, instant)
}
