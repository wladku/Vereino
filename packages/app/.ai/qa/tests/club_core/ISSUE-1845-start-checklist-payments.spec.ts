import { expect, test, type APIRequestContext } from '@playwright/test'
import { call, calendarDate, createClub } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { createGroup, createSeason } from '../_fixtures/groups'
import { createFee } from '../_fixtures/payments'

// TEST-CS04 (payments part) of the club start checklist spec phase 3 (`.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`,
// REQ-CS01, REQ-CS04, AC-CS01, AC-CS04, Q-CS04; #1845). A fresh club with `payments` on answers all twelve lines in
// runbook order (the `schedule` line since #2096); `fees` and `online_payment` are optional, link their pages and never
// count in the 9 required steps.
// A fee turns `fees` done; refused keys leave `online_payment` open, and the club's test-mode Stripe keys saved through
// `payments.stripe_keys.save` (the integration runner's account check, as in `ISSUE-1147-club-stripe-keys`) turn it
// done; the required count does not move. The fold with both optional lines open is TEST-CS05
// (`ISSUE-1843-start-checklist-widget.spec.ts`); a club with `payments` off (nine lines) and keys stored with the
// integration switched off are unit tests (`club_core/services/__tests__/start-checklist.test.ts`,
// `payments/lib/__tests__/start-steps.test.ts`): the running app cannot switch a module off.
test.describe.configure({ timeout: 300_000 })

const ROUTE = '/api/club_core/start-checklist'
const PAYMENTS_STEPS = ['fees', 'online_payment']

type Line = {
  key: string
  module: string
  state: 'done' | 'open' | 'unknown'
  required: boolean
  href: string
  labelKey: string
  hintKey: string
}
type Checklist = { items: Line[]; requiredDone: number; requiredTotal: number; complete: boolean }

async function checklist(request: APIRequestContext, token: string): Promise<Checklist> {
  const result = await call<Checklist>(request, 'GET', ROUTE, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as Checklist
}

async function paymentsStates(request: APIRequestContext, token: string): Promise<string[]> {
  const body = await checklist(request, token)
  return PAYMENTS_STEPS.map((key) => body.items.find((line) => line.key === key)?.state ?? 'absent')
}

test('TEST-CS04 the optional fees and online payment lines turn done without moving the required count', async ({
  request,
}) => {
  const club = await createClub(request, 'cs04p')
  try {
    const token = club.adminToken
    const first = await checklist(request, token)
    expect(first.items.map((line) => line.key)).toEqual([
      'settings',
      'structure',
      'season',
      'groups',
      'schedule',
      'families',
      'families_invited',
      'fees',
      'online_payment',
      'coaches',
      'club_page',
      'first_coach_sign_in',
    ])
    expect(first.items.filter((line) => line.module === 'payments')).toEqual([
      expect.objectContaining({
        key: 'fees',
        state: 'open',
        required: false,
        href: '/backend/payments/fees',
        labelKey: 'payments.startChecklist.steps.fees.title',
        hintKey: 'payments.startChecklist.steps.fees.hint',
      }),
      expect.objectContaining({
        key: 'online_payment',
        state: 'open',
        required: false,
        href: '/backend/payments/online',
        labelKey: 'payments.startChecklist.steps.online_payment.title',
        hintKey: 'payments.startChecklist.steps.online_payment.hint',
      }),
    ])
    expect(first.items.filter((line) => line.required)).toHaveLength(9)
    expect(first).toMatchObject({ requiredDone: 0, requiredTotal: 9, complete: false })

    // Fees: one fee of a group.
    const section = await createStructure(request, token, 'sections', { name: 'Akademia' })
    await createSeason(request, token, {
      name: 'Sezon bieżący',
      startsOn: calendarDate(-30),
      endsOn: calendarDate(300),
    })
    const group = await createGroup(request, token, { sectionId: section, name: 'Żaki', kind: 'team' })
    expect(await paymentsStates(request, token)).toEqual(['open', 'open'])
    await createFee(request, token, {
      name: 'Żaki',
      groupId: group,
      period: 'monthly',
      amount: 15000,
      dueDay: 5,
      validFrom: calendarDate(-1),
    })
    expect(await paymentsStates(request, token)).toEqual(['done', 'open'])

    // Online payment: keys Stripe refuses are not stored, so the line stays open.
    // Short fake keys built from a marker (as in ISSUE-1147), so no literal looks like a stored secret.
    const marker = 'cs04p'
    const keys = {
      publishableKey: `pk_test_${marker}Pk001`,
      secretKey: `sk_test_${marker}Sk001`,
      webhookSecret: `whsec_${marker}Wh001`,
    }
    const refused = await call(request, 'PUT', '/api/payments/stripe-keys', token, {
      data: { ...keys, secretKey: 'sk_test_unreachableCs04' },
    })
    expect(refused.status, JSON.stringify(refused.body)).toBe(422)
    expect(await paymentsStates(request, token)).toEqual(['done', 'open'])

    // The club's test keys stored and the integration switched on: done in test mode, before the club goes live.
    const saved = await call<{ configured?: boolean; enabled?: boolean; mode?: string }>(
      request,
      'PUT',
      '/api/payments/stripe-keys',
      token,
      { data: keys },
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(200)
    expect(saved.body).toMatchObject({ configured: true, enabled: true, mode: 'test' })
    expect(await paymentsStates(request, token)).toEqual(['done', 'done'])

    // The optional lines never move the required count: structure (no place), settings, people and the club page are
    // still open, season and groups are done.
    const last = await checklist(request, token)
    expect(last).toMatchObject({ requiredDone: 2, requiredTotal: 9, complete: false })
    expect(JSON.stringify(last)).not.toContain('cs04p')
  } finally {
    await club.cleanup()
  }
})
