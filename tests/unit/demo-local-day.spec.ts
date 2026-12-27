import { describe, expect, it } from 'vitest'
import { hhmm, localDate, tzShortName, utcDaysForLocalDay } from '../../utils/demo-local-day'

describe('demo-local-day', () => {
  it('un día local al oeste de UTC toca ese día UTC y el siguiente', () => {
    expect(utcDaysForLocalDay('2026-12-25', 'America/New_York')).toEqual(['2026-12-25', '2026-12-26'])
  })

  it('un día local al este de UTC toca el anterior y ese día', () => {
    expect(utcDaysForLocalDay('2026-12-25', 'Europe/Madrid')).toEqual(['2026-12-24', '2026-12-25'])
  })

  it('en UTC es un solo día', () => {
    expect(utcDaysForLocalDay('2026-12-25', 'UTC')).toEqual(['2026-12-25'])
  })

  it('hora y fecha locales de un volumen del catálogo (ISO con offset)', () => {
    const iso = '2026-12-26T02:10:00+00:00'
    expect(hhmm(iso, 'America/New_York')).toBe('21:10')
    expect(localDate(Date.parse(iso), 'America/New_York')).toBe('2026-12-25')
    expect(hhmm(iso, 'UTC')).toBe('02:10')
  })

  it('nombre corto de la zona, con horario de verano', () => {
    expect(tzShortName(Date.parse('2026-12-25T12:00:00Z'), 'America/New_York')).toBe('GMT-5')
    expect(tzShortName(Date.parse('2026-07-01T12:00:00Z'), 'America/New_York')).toBe('GMT-4')
    expect(tzShortName(Date.parse('2026-07-01T12:00:00Z'), 'UTC')).toBe('UTC')
  })
})
