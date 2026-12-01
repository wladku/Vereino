import { describe, expect, it } from '@jest/globals'
import exampleJson from '../../../../../../../docs/ops/pilot-club.example.json'
import { parsePilotProfile, pilotContact, PILOT_PROFILE_MAX_BYTES, type PilotProfile } from '../pilot-seed/profile'

function exampleProfile(): Record<string, unknown> {
  const example = structuredClone(exampleJson) as Record<string, unknown>
  example.groups = (example.groups as unknown[]).slice(0, 1)
  delete example.childrenPerGroup
  ;(example.accounts as Record<string, unknown>).coachEmail = 'Trener@Pilot.example'
  return example
}

function problemsOf(value: unknown): { path: string; problem: string }[] {
  const parsed = parsePilotProfile(JSON.stringify(value))
  return parsed.ok ? [] : parsed.problems
}

describe('parsePilotProfile (pilot club seed spec PL-REQ-04)', () => {
  it('accepts the example and fills the defaults', () => {
    const parsed = parsePilotProfile(JSON.stringify(exampleProfile()))
    expect(parsed.ok).toBe(true)
    const profile = (parsed as { ok: true; profile: PilotProfile }).profile
    expect(profile.childrenPerGroup).toBe(9)
    expect(profile.accounts.coachEmail).toBe('trener@pilot.example')
  })

  it('refuses a file that is not JSON or too large', () => {
    expect(parsePilotProfile('{')).toEqual({ ok: false, problems: [{ path: '', problem: 'not valid JSON' }] })
    const big = parsePilotProfile(' '.repeat(PILOT_PROFILE_MAX_BYTES + 1))
    expect(big.ok).toBe(false)
  })

  it('lists every problem with its path, unknown keys included', () => {
    const profile = exampleProfile()
    const group = (profile.groups as Record<string, unknown>[])[0]
    Object.assign(group, {
      start: '18:00',
      end: '17:00',
      weekdays: ['mon', 'mon'],
      birthYears: [2018, 2018],
      monthlyFee: 10.005,
    })
    ;(profile.club as Record<string, unknown>).logo = 'x'
    const paths = problemsOf(profile).map((problem) => problem.path)
    expect(paths).toEqual(
      expect.arrayContaining([
        'club',
        'groups.0.end',
        'groups.0.weekdays',
        'groups.0.birthYears',
        'groups.0.monthlyFee',
      ]),
    )
  })

  it('refuses equal test e-mails and two groups with one name', () => {
    const profile = exampleProfile()
    profile.accounts = { coachFirstName: 'Marek', coachEmail: 'same@example.org', parentEmail: 'SAME@example.org' }
    const group = (profile.groups as unknown[])[0]
    profile.groups = [group, group]
    expect(problemsOf(profile).map((problem) => problem.path)).toEqual(['accounts.parentEmail', 'groups'])
  })
})

describe('pilotContact', () => {
  it('uses placeholders unless the profile names real contact data', () => {
    const parsed = parsePilotProfile(JSON.stringify(exampleProfile())) as { ok: true; profile: PilotProfile }
    expect(pilotContact('orly', parsed.profile)).toEqual({ email: 'kontakt@orly.example', phone: '600 000 001' })
    const withContact = exampleProfile()
    ;(withContact.club as Record<string, unknown>).contact = {
      email: 'biuro@orly.example.org',
      phone: '+48 22 000 00 00',
    }
    const real = parsePilotProfile(JSON.stringify(withContact)) as { ok: true; profile: PilotProfile }
    expect(pilotContact('orly', real.profile)).toEqual({ email: 'biuro@orly.example.org', phone: '+48 22 000 00 00' })
  })
})
