import { describe, expect, it } from 'vitest'
import type { Radar } from '#shared/contract'
import { zAlertRuleInput } from '#shared/contract'
import { coverageOf, draftIssue, fromClock, newDraft, normalize, toClock } from '~/utils/alerts/rule-form'
import radars from '~/server/dal/fixtures/radars.json'

const RADARS = radars as unknown as Radar[]
const BYX = RADARS.find(r => r.site_id === 'BYX')!
const placed = { ...newDraft('Casa'), lat: BYX.lat, lon: BYX.lon }

describe('formulario de reglas', () => {
  it('el borrador nuevo solo necesita ubicación, y lo que guarda lo acepta la API', () => {
    expect(draftIssue(newDraft('Casa'), RADARS)).toBe('location')
    expect(draftIssue(placed, RADARS)).toBeNull()
    const parsed = zAlertRuleInput.parse(normalize(placed))
    expect(parsed.radiusKm).toBe(30)
    expect(parsed.triggers.tvs).toEqual({ enabled: true, ignoreQuiet: true })
    expect(parsed.triggers.cellDbz.enabled).toBe(true)
  })

  it('la ubicación se guarda redondeada aunque el cliente la mande exacta', () => {
    expect(zAlertRuleInput.parse({ ...normalize(placed), lat: 25.7616798, lon: -80.1917902 }))
      .toMatchObject({ lat: 25.762, lon: -80.192 })
  })

  it('dice qué falta', () => {
    expect(draftIssue({ ...placed, name: '  ' }, RADARS)).toBe('name')
    expect(draftIssue({ ...placed, scope: 'site' }, RADARS)).toBe('site')
    expect(draftIssue({ ...placed, lat: -45, lon: 100 }, RADARS)).toBe('uncovered')
    expect(draftIssue(placed, [])).toBe('noRadars')
    expect(draftIssue({ ...placed, radiusKm: 0 }, RADARS)).toBe('radius')
    const off = { ...placed.triggers, tvs: { enabled: false, ignoreQuiet: true }, cellDbz: { enabled: false, minDbz: 55 } }
    expect(draftIssue({ ...placed, triggers: off }, RADARS)).toBe('triggers')
    const onlyLightning = { ...off, lightning: { enabled: true, minStrikes: 1 } }
    expect(draftIssue({ ...placed, triggers: onlyLightning }, RADARS)).toBeNull()
    expect(draftIssue({ ...placed, scope: 'site', siteId: 'BYX', triggers: onlyLightning }, RADARS)).toBe('triggers')
    // «Acercándose» no cuenta en un radar completo: no se evalúa.
    const onlyForecast = { ...off, forecastEntry: { enabled: true, minDbz: 50 } }
    expect(draftIssue({ ...placed, triggers: onlyForecast }, RADARS)).toBeNull()
    expect(draftIssue({ ...placed, scope: 'site', siteId: 'BYX', triggers: onlyForecast }, RADARS)).toBe('triggers')
  })

  it('cambiar de ámbito no deja restos del anterior', () => {
    expect(normalize({ ...placed, scope: 'site', siteId: 'BYX' })).toMatchObject({ siteId: 'BYX', lat: null, lon: null })
    expect(normalize({ ...placed, siteId: 'BYX' })).toMatchObject({ siteId: null, lat: BYX.lat })
  })

  it('la cobertura distingue cerca, lejos y nada', () => {
    const north = (deg: number) => coverageOf({ lat: 37.654 + deg, lon: -97.443 }, RADARS.filter(r => r.site_id === 'ICT'))
    expect(north(1)).toMatchObject({ siteId: 'ICT', level: 'good' })
    expect(north(3)).toMatchObject({ level: 'far' })
    expect(north(5)).toMatchObject({ level: 'none' })
    expect(coverageOf({ lat: null, lon: null }, RADARS)).toBeNull()
  })

  it('reloj', () => {
    expect(toClock(22 * 60 + 5)).toBe('22:05')
    expect(fromClock('07:30')).toBe(450)
    expect(fromClock('')).toBeNull()
    expect(fromClock('24:00')).toBeNull()
  })
})
