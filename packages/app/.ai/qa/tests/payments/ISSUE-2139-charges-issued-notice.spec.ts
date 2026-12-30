import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { readNotifications } from '../_fixtures/activities'
import {
  OPTIMISTIC_LOCK_HEADER,
  birthDateTurning,
  calendarDate,
  call,
  createAccount,
  createClub,
  createPerson,
  signInAs,
  type Club,
} from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { awaitEmails, emailsTo } from '../_fixtures/communication'
import { addMembership, createGroup } from '../_fixtures/groups'
import { uniqueAddress } from '../_fixtures/messaging'
import { createGuardianship } from '../_fixtures/people'
import { createFee, generate, periodFromNow } from '../_fixtures/payments'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-2139 (P63 of the gap analysis round 5, medium part; owner decision of 2026-12-30): once a month's charges are
// issued, each payer hears once, before anything is overdue (`payments.charges_issued`, e-mail and in the app, on the
// channels of the overdue reminder). In KS Victoria the group Żaki has a monthly fee; Ewa (an address and an account)
// pays for Ola and Ela, Piotr (an address, no account) pays for Adam, and Bartek has no payer. Club B has its own payer.
// - Generating the current month sends one notice to Ewa listing both her children (e-mail and in the app) and one
//   e-mail to Piotr naming only Adam; nothing for Bartek, never a notice in club B's scope.
// - Generating the month again, undoing it and generating it again sends no second notice; a back-filled earlier month
//   sends none; the next month sends its own one.
// - Club B's generation reaches only its own payer, and club A's keys exist only in club A.
test.describe.configure({ timeout: 300_000 })

type Generation = { id: string; kind: string; period: string; created: number; updatedAt: string }

type Setting = {
  club: Club
  ewa: { personId: string; email: string; token: string }
  piotr: { personId: string; email: string }
}

const keyOf = (period: string, payerPersonId: string) => `payments:charges-issued:${period}:${payerPersonId}`

/** The "charges issued" dispatch keys of the club (scoped: another club's keys are never counted). */
async function issuedKeys(club: Club): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ idempotency_key: string }>(
      `select idempotency_key from foundation_dispatches
        where tenant_id = $1 and organization_id = $2 and idempotency_key like 'payments:charges-issued:%'
        order by idempotency_key`,
      [club.tenant.tenantId, club.tenant.organizationId],
    )
    return rows.map((row) => row.idempotency_key)
  })
}

/** Every organization a dispatch of `key` exists in, across tenants. */
async function organizationsOf(key: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ organization_id: string }>(
      `select organization_id from foundation_dispatches where idempotency_key = $1`,
      [key],
    )
    return rows.map((row) => row.organization_id)
  })
}

/** The persons the dispatch of `key` reached in the club. */
async function recipientsOf(club: Club, key: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ person_id: string | null }>(
      `select distinct r.person_id
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.tenant_id = $1 and d.organization_id = $2 and d.idempotency_key = $3`,
      [club.tenant.tenantId, club.tenant.organizationId, key],
    )
    return rows.flatMap((row) => (row.person_id ? [row.person_id] : []))
  })
}

async function child(request: APIRequestContext, admin: string, groupId: string, firstName: string, since: string) {
  const personId = await createPerson(request, admin, {
    firstName,
    lastName: 'Wystawiona',
    birthDate: birthDateTurning(9),
  })
  await addMembership(request, admin, { groupId, personId, role: 'participant', validFrom: since })
  return personId
}

async function payerOf(request: APIRequestContext, admin: string, guardian: string, ward: string, since: string) {
  await createGuardianship(request, admin, {
    guardianPersonId: guardian,
    wardPersonId: ward,
    relation: 'parent',
    isPrimaryPayer: true,
    validFrom: since,
  })
}

async function victoria(request: APIRequestContext, slug: string, withPiotr: boolean): Promise<Setting> {
  const club = await createClub(request, slug)
  const admin = club.adminToken
  const since = calendarDate(-120)
  const academy = await createStructure(request, admin, 'sections', { name: 'Akademia piłkarska' })
  const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
  const ewaEmail = uniqueAddress(`ewa-${slug}`)
  const ewa = await createPerson(request, admin, {
    firstName: 'Ewa',
    lastName: 'Wystawiona',
    birthDate: birthDateTurning(40),
    email: ewaEmail,
  })
  const created = await createAccount(request, admin, ewa, ewaEmail)
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const ewaUserId = String(created.body?.userId)
  club.extraUserIds.push(ewaUserId)
  const ewaToken = await signInAs(request, club, ewaUserId, ewaEmail)
  for (const name of withPiotr ? ['Ola', 'Ela'] : ['Iga']) {
    await payerOf(request, admin, ewa, await child(request, admin, zaki, name, since), since)
  }
  const piotrEmail = uniqueAddress(`piotr-${slug}`)
  const piotr = await createPerson(request, admin, {
    firstName: 'Piotr',
    lastName: 'Wystawiony',
    birthDate: birthDateTurning(42),
    email: piotrEmail,
  })
  if (withPiotr) {
    await payerOf(request, admin, piotr, await child(request, admin, zaki, 'Adam', since), since)
    await child(request, admin, zaki, 'Bartek', since)
  }
  await createFee(request, admin, {
    name: 'Żaki',
    groupId: zaki,
    period: 'monthly',
    amount: 12000,
    dueDay: 28,
    validFrom: since,
  })
  return {
    club,
    ewa: { personId: ewa, email: ewaEmail, token: ewaToken },
    piotr: { personId: piotr, email: piotrEmail },
  }
}

/** The subject of the notice, any month, total and names (each payer has their own address). */
const ISSUED_SUBJECT = uiText('payments.email.chargesIssued.subject')

test('ISSUE-2139 a payer hears once when the month’s charges are issued', async ({ request }) => {
  test.setTimeout(300_000)
  const settings: Setting[] = []
  try {
    const a = await victoria(request, 'issue-2139-a', true)
    settings.push(a)
    const b = await victoria(request, 'issue-2139-b', false)
    settings.push(b)
    const admin = a.club.adminToken
    const current = periodFromNow(0)
    const ewaKey = keyOf(current, a.ewa.personId)
    const piotrKey = keyOf(current, a.piotr.personId)

    // --- The current month: one notice per payer, not one per charge ---
    const first = await generate(request, admin, current)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    expect(first.body).toMatchObject({ created: 4, payerMissing: 1 })
    await expect.poll(() => issuedKeys(a.club), { timeout: 60_000 }).toEqual([ewaKey, piotrKey].sort())
    expect(await recipientsOf(a.club, ewaKey)).toEqual([a.ewa.personId])
    expect(await recipientsOf(a.club, piotrKey)).toEqual([a.piotr.personId])

    const [ewaMail] = await awaitEmails(a.ewa.email, ISSUED_SUBJECT)
    expect(ewaMail?.subject).toContain('Ola')
    expect(ewaMail?.subject).toContain('Ela')
    expect(ewaMail?.text).toContain('Żaki')
    expect(ewaMail?.text).toMatch(/GW-[A-Z0-9]{4}/)
    expect(ewaMail?.text).not.toContain('Adam')
    expect(ewaMail?.text).not.toContain('Bartek')
    const [piotrMail] = await awaitEmails(a.piotr.email, ISSUED_SUBJECT)
    expect(piotrMail?.subject).toContain('Adam')
    expect(piotrMail?.text).not.toContain('Ola')
    expect(piotrMail?.text).not.toContain('Ela')
    await expect
      .poll(
        async () =>
          (await readNotifications(request, a.ewa.token)).filter((item) => item.type === 'payments.charges_issued')
            .length,
        { timeout: 60_000 },
      )
      .toBe(1)

    // --- Again: a repeated run, an undo and a re-generation, a back-filled earlier month send nothing more ---
    const repeated = await generate(request, admin, current)
    expect(repeated.body).toMatchObject({ created: 0, skipped: 4 })
    const runs = await call<{ items?: Generation[] }>(request, 'GET', '/api/payments/charge-generations', admin)
    // The first run, which created the charges (the repeated one is listed too, with nothing created).
    const run = runs.body?.items?.find((item) => item.kind === 'period' && item.period === current && item.created > 0)
    if (!run) throw new Error('[internal] the month generation is not listed')
    const undone = await call(request, 'POST', `/api/payments/charge-generations/${run.id}/undo`, admin, {
      data: {},
      headers: { [OPTIMISTIC_LOCK_HEADER]: run.updatedAt },
    })
    expect(undone.status, JSON.stringify(undone.body)).toBe(200)
    expect((await generate(request, admin, current)).body).toMatchObject({ created: 4 })
    expect((await generate(request, admin, periodFromNow(-1))).body).toMatchObject({ created: 4 })
    // The next month's own notice is the marker that the events before it were handled.
    const next = periodFromNow(1)
    expect((await generate(request, admin, next)).body).toMatchObject({ created: 4 })
    await expect
      .poll(() => issuedKeys(a.club), { timeout: 60_000 })
      .toEqual([ewaKey, piotrKey, keyOf(next, a.ewa.personId), keyOf(next, a.piotr.personId)].sort())
    await awaitEmails(a.ewa.email, ISSUED_SUBJECT, 2)
    expect(emailsTo(a.ewa.email, ISSUED_SUBJECT)).toHaveLength(2)

    // --- Club B: its own payer only; nothing of club A crosses ---
    expect(await issuedKeys(b.club)).toEqual([])
    expect((await generate(request, b.club.adminToken, current)).body).toMatchObject({ created: 1 })
    const bKey = keyOf(current, b.ewa.personId)
    await expect.poll(() => issuedKeys(b.club), { timeout: 60_000 }).toEqual([bKey])
    const [bMail] = await awaitEmails(b.ewa.email, ISSUED_SUBJECT)
    expect(bMail?.subject).toContain('Iga')
    expect(bMail?.text).not.toContain('Ola')
    expect(emailsTo(b.ewa.email, ISSUED_SUBJECT)).toHaveLength(1)
    expect(emailsTo(a.ewa.email, ISSUED_SUBJECT).filter((mail) => mail.subject.includes('Iga'))).toHaveLength(0)
    expect(await organizationsOf(ewaKey)).toEqual([a.club.tenant.organizationId])
    expect(await organizationsOf(bKey)).toEqual([b.club.tenant.organizationId])
    expect(await issuedKeys(a.club)).toHaveLength(4)
  } finally {
    for (const setting of settings) await setting.club.cleanup()
  }
})
