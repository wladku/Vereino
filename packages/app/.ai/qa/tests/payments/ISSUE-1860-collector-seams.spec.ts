import { expect, test } from '@playwright/test'
import { birthDateTurning, calendarDate, createClub, createPerson, createStaff, signInAs } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'
import { createGuardianship } from '../_fixtures/people'
import {
  checkout,
  collectorSeamsInProbe,
  createFee,
  gatewayWebhook,
  generate,
  getCharge,
  myCharges,
  periodFromNow,
  reversePayment,
  startCheckout,
  type CollectorOutcome,
} from '../_fixtures/payments'

// ISSUE-1860 (D-067 PC-5, PC-6, PC-7): the generic seams a module calls through DI, exercised in a probe process
// against the real database, since they have no route of their own.
// - PC-7 `groups.activeParticipantNames`: the participants' names only, sorted, never a coach.
// - PC-6 `payments.chargesOfGroups`: the fee charges of the groups due in a period, with the settling payment.
// - PC-5 `payments.externalCollections`: two concurrent collections of one charge — one wins with a KP number, the
//   other answers 409 `charge_already_paid`; the checkout of the collected charge answers 409 `charge_not_open`; a
//   collection racing the online capture of a checkout pays the charge once (either the collection answers 409, or the
//   late capture becomes an overpayment "to refund"); the label is encrypted at rest; the core reversal keeps the
//   collector.
test.describe.configure({ timeout: 420_000 })

type Collect = { outcomes: CollectorOutcome[] }
type ChargesOfGroups = {
  items: Array<{
    chargeId: string
    groupId: string
    personId: string
    firstName: string
    lastName: string
    feeName: string
    amountDue: number
    status: string
    paidOn: string | null
    method: string | null
    collectorType: string | null
  }>
}

const COLLECTOR = { type: 'probe.collector', id: '0b4cbb34-3f8f-4b8e-9d55-7a7d1f1f1860', label: 'Probe Collector 1860' }

test('ISSUE-1860 external collections, group charges read and participant names', async ({ request }) => {
  test.setTimeout(420_000)
  const club = await createClub(request, 'issue-1860')
  try {
    const admin = club.adminToken
    const scope = club.tenant
    const academy = await createStructure(request, admin, 'sections', { name: 'Akademia' })
    const zaki = await createGroup(request, admin, { sectionId: academy, name: 'Żaki', kind: 'team' })
    const empty = await createGroup(request, admin, { sectionId: academy, name: 'Orliki', kind: 'team' })
    const kasia = await createStaff(request, club, {
      firstName: 'Kasia',
      lastName: 'Kowalska',
      birthDate: birthDateTurning(38),
    })
    const coach = await createPerson(request, admin, {
      firstName: 'Trener',
      lastName: 'Adamski',
      birthDate: birthDateTurning(40),
    })
    await addMembership(request, admin, { groupId: zaki, personId: coach, role: 'coach', validFrom: calendarDate(-62) })
    const wards: Record<string, string> = {}
    for (const firstName of ['Ola', 'Jaś']) {
      const ward = await createPerson(request, admin, {
        firstName,
        lastName: 'Kowalska',
        birthDate: birthDateTurning(firstName === 'Ola' ? 10 : 8),
      })
      await createGuardianship(request, admin, {
        guardianPersonId: kasia.personId,
        wardPersonId: ward,
        relation: 'parent',
        isPrimaryPayer: true,
        validFrom: calendarDate(-62),
      })
      await addMembership(request, admin, {
        groupId: zaki,
        personId: ward,
        role: 'participant',
        validFrom: calendarDate(-62),
      })
      wards[firstName] = ward
    }
    await createFee(request, admin, {
      name: 'Składka Żaki',
      groupId: zaki,
      period: 'monthly',
      amount: 15000,
      dueDay: 10,
      validFrom: calendarDate(-62),
    })
    expect((await generate(request, admin, periodFromNow(0))).body).toMatchObject({ created: 2 })
    const today = calendarDate(0)
    const period = { from: calendarDate(-40), to: calendarDate(40) }

    // PC-7: names only, sorted by surname then first name; the coach is no participant; an empty group has none.
    const names = await collectorSeamsInProbe<{ names: Record<string, unknown> }>(scope, {
      op: 'names',
      groupIds: [zaki, empty],
      onDate: today,
    })
    expect(names.names).toEqual({
      [zaki]: [
        { firstName: 'Jaś', lastName: 'Kowalska' },
        { firstName: 'Ola', lastName: 'Kowalska' },
      ],
      [empty]: [],
    })

    // PC-6 before any payment: both charges open, nothing about how they were paid.
    const before = await collectorSeamsInProbe<ChargesOfGroups>(scope, {
      op: 'charges',
      groupIds: [zaki, empty],
      period,
    })
    expect(before.items).toHaveLength(2)
    expect(before.items.map((item) => item.firstName)).toEqual(['Jaś', 'Ola'])
    for (const item of before.items) {
      expect(item).toMatchObject({ groupId: zaki, feeName: 'Składka Żaki', amountDue: 15000, status: 'open' })
      expect(item).toMatchObject({ paidOn: null, method: null, collectorType: null })
      expect(Object.keys(item).sort()).toEqual(
        [
          'amountDue',
          'chargeId',
          'collectorType',
          'dueDate',
          'feeName',
          'firstName',
          'groupId',
          'lastName',
          'method',
          'paidOn',
          'personId',
          'status',
        ].sort(),
      )
    }
    const olaCharge = before.items.find((item) => item.personId === wards.Ola)?.chargeId as string
    const jasCharge = before.items.find((item) => item.personId === wards['Jaś'])?.chargeId as string

    // PC-5: refusals before anything is written.
    const future = await collectorSeamsInProbe<Collect>(scope, {
      op: 'collect',
      calls: [
        {
          chargeId: olaCharge,
          method: 'cash',
          amount: 15000,
          paidOn: calendarDate(1),
          collector: COLLECTOR,
          origin: 'probe.fees',
        },
        {
          chargeId: olaCharge,
          method: 'cash',
          amount: 15001,
          paidOn: today,
          collector: COLLECTOR,
          origin: 'probe.fees',
        },
      ],
    })
    expect(future.outcomes).toEqual([
      expect.objectContaining({ ok: false, status: 422, code: 'payment_date_in_future' }),
      expect.objectContaining({ ok: false, status: 422, code: 'cash_exceeds_selected' }),
    ])

    // PC-5: two concurrent collections of Ola's charge — one wins with a KP number, the other answers 409.
    const call = {
      chargeId: olaCharge,
      method: 'cash',
      amount: 15000,
      paidOn: today,
      collector: COLLECTOR,
      origin: 'probe.fees',
    }
    const raced = await collectorSeamsInProbe<Collect>(scope, { op: 'collect', calls: [call, call] })
    const won = raced.outcomes.filter((outcome): outcome is Extract<CollectorOutcome, { ok: true }> => outcome.ok)
    const lost = raced.outcomes.filter((outcome) => !outcome.ok)
    expect(won, JSON.stringify(raced.outcomes)).toHaveLength(1)
    expect(lost[0]).toMatchObject({ ok: false, status: 409, code: 'charge_already_paid' })
    const collected = won[0]
    expect(collected.result).toMatchObject({
      chargeId: olaCharge,
      amount: 15000,
      method: 'cash',
      chargeStatus: 'paid',
      remaining: 0,
      collector: COLLECTOR,
      origin: 'probe.fees',
    })
    expect(collected.result.receiptNumber).toMatch(/^KP\/\d{4}\/\d{2}\/\d{3}$/)
    const ola = await getCharge(request, admin, olaCharge)
    expect(ola).toMatchObject({ status: 'paid', paid: 15000, remaining: 0 })
    expect(ola.payments).toHaveLength(1)

    // The online checkout keeps refusing a charge that is already paid.
    const token = await signInAs(request, club, kasia.userId, kasia.email)
    const refused = await startCheckout(request, token, [olaCharge])
    expect(refused.status, JSON.stringify(refused.body)).toBe(409)
    expect(refused.body).toMatchObject({ code: 'charge_not_open' })

    // PC-5 racing the online checkout on Jaś's charge: the capture and a transfer collection land together.
    expect((await myCharges(request, token)).body?.items?.find((item) => item.id === jasCharge)).toMatchObject({
      status: 'open',
    })
    const started = await checkout(request, token, [jasCharge])
    const [, race] = await Promise.all([
      gatewayWebhook(request, { sessionId: started.sessionId, status: 'captured', amountReceived: 150 }),
      collectorSeamsInProbe<Collect>(scope, {
        op: 'collect',
        calls: [{ ...call, chargeId: jasCharge, method: 'transfer' }],
      }),
    ])
    await expect
      .poll(async () => (await getCharge(request, admin, jasCharge)).payments.some((p) => p.method === 'online'), {
        timeout: 30_000,
      })
      .toBe(true)
    const jas = await getCharge(request, admin, jasCharge)
    // Paid once: exactly one payment counts towards the charge.
    expect(jas).toMatchObject({ status: 'paid', paid: 15000, remaining: 0 })
    const counted = jas.payments.filter((payment) => !payment.overpayment && payment.amount > 0)
    expect(counted, JSON.stringify(jas.payments)).toHaveLength(1)
    if (race.outcomes[0]?.ok) {
      // The collection won the lock: the late capture is an overpayment "to refund".
      expect(counted[0]).toMatchObject({ method: 'transfer' })
      expect(jas.payments.find((payment) => payment.method === 'online')).toMatchObject({ overpayment: true })
    } else {
      expect(race.outcomes[0]).toMatchObject({ ok: false, status: 409, code: 'charge_already_paid' })
      expect(counted[0]).toMatchObject({ method: 'online' })
    }
    // Afterwards, either way, another collection of the paid charge answers 409.
    const again = await collectorSeamsInProbe<Collect>(scope, {
      op: 'collect',
      calls: [{ ...call, chargeId: jasCharge }],
    })
    expect(again.outcomes[0]).toMatchObject({ ok: false, status: 409, code: 'charge_already_paid' })

    // PC-6 after: Ola paid in cash by the collector.
    const after = await collectorSeamsInProbe<ChargesOfGroups>(scope, { op: 'charges', groupIds: [zaki], period })
    expect(after.items.find((item) => item.chargeId === olaCharge)).toMatchObject({
      status: 'paid',
      paidOn: today,
      method: 'cash',
      collectorType: COLLECTOR.type,
    })
    expect(after.items.find((item) => item.chargeId === jasCharge)).toMatchObject({ status: 'paid', paidOn: today })

    // At rest: the label is encrypted; no club person holds the cash.
    const stored = await collectorSeamsInProbe<{ rows: Array<Record<string, string | null>> }>(scope, {
      op: 'stored',
      paymentIds: [collected.result.paymentId],
    })
    expect(stored.rows[0]).toMatchObject({
      collector_type: COLLECTOR.type,
      collector_id: COLLECTOR.id,
      origin: 'probe.fees',
      receipt_number: collected.result.receiptNumber,
      collected_by_person_id: null,
    })
    expect(stored.rows[0]?.collector_label).toBeTruthy()
    expect(stored.rows[0]?.collector_label).not.toBe(COLLECTOR.label)

    // The core reversal corrects a collection and keeps its collector; the charge is open again.
    const reversed = await reversePayment(request, admin, collected.result.paymentId, ola.updatedAt, {
      reason: 'Recorded on the wrong charge',
    })
    expect(reversed.status, JSON.stringify(reversed.body)).toBe(201)
    const reversal = await collectorSeamsInProbe<{ rows: Array<Record<string, string | null>> }>(scope, {
      op: 'stored',
      paymentIds: [String(reversed.body?.paymentId)],
    })
    expect(reversal.rows[0]).toMatchObject({
      collector_type: COLLECTOR.type,
      collector_id: COLLECTOR.id,
      origin: 'probe.fees',
      reverses_payment_id: collected.result.paymentId,
    })
    expect(reversal.rows[0]?.collector_label).not.toBe(COLLECTOR.label)
    const reopened = await collectorSeamsInProbe<ChargesOfGroups>(scope, { op: 'charges', groupIds: [zaki], period })
    expect(reopened.items.find((item) => item.chargeId === olaCharge)).toMatchObject({
      status: 'open',
      paidOn: null,
      method: null,
    })
  } finally {
    await club.cleanup()
  }
})
