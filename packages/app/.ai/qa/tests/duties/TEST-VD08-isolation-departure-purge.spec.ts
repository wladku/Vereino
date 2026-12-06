import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  OPTIMISTIC_LOCK_HEADER,
  calendarDate,
  call,
  createClub,
  createSecondOrganization,
  mercato,
} from '../_fixtures/club'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import {
  contactsOf,
  dbCount,
  dbRow,
  dutiesClubFor,
  dutiesView,
  dutyNoticeTypes,
  release,
  runDutiesDaily,
  setDuties,
  signUp,
  slotAs,
  slotOn,
  updateSlot,
} from '../_fixtures/duties'

// TEST-VD08 (volunteer duty spec REQ-VD08, Q-VD05, Q-VD06a; #1126): club B's administrator (duties on in club B) reads
// club A's session, slot and sign-up as unknown ids (404); the data export of a volunteer holds their own sign-up; the
// volunteer's departure withdraws their future duty, frees the place and tells the section's coordinator; their erasure
// deletes their sign-ups; the daily job deletes slots (and their sign-ups) that ended more than 13 months ago and keeps
// younger ones. The club export and deletion of the `duties` tables are covered by TEST-M07 through `club-tables.ts`.
test.describe.configure({ timeout: 600_000 })

test('TEST-VD08 club B ids are unknown; departure, erasure, export and the 13-month purge include duties', async ({
  request,
}) => {
  const club = await createClub(request, 'test-vd08-isolation-departure')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const admin = club.adminToken
    const startAt = new Date(duties.occurrenceStartAt).getTime()
    const at = (minutes: number) => new Date(startAt + minutes * 60_000).toISOString()
    const kiosk = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 2 })
    const adultSignUp = await signUp(request, duties.adult.token, kiosk.id)
    expect(adultSignUp.status, JSON.stringify(adultSignUp.body)).toBe(201)
    const old = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Stary dyżur',
      capacity: 1,
      startsAt: at(-120),
      endsAt: at(-90),
    })
    const recent = await slotOn(request, duties.coach.token, {
      occurrenceId: occurrence,
      name: 'Zeszłoroczny dyżur',
      capacity: 1,
      startsAt: at(-60),
      endsAt: at(-30),
    })
    expect((await signUp(request, duties.g2.token, old.id)).status).toBe(201)
    expect((await signUp(request, duties.g2.token, recent.id)).status).toBe(201)

    // Club B: club A's ids answer like unknown ones.
    const clubB = await createSecondOrganization(request, club)
    await setDuties(request, clubB.adminToken, { enabled: true })
    const foreignView = await dutiesView(request, clubB.adminToken, occurrence)
    expect(foreignView.status).toBe(404)
    expect(foreignView.body?.code).toBe('duties_session_not_found')
    expect((await contactsOf(request, clubB.adminToken, kiosk.id)).status).toBe(404)
    expect(
      (await updateSlot(request, clubB.adminToken, kiosk.id, { capacity: 3, updatedAt: kiosk.updatedAt })).status,
    ).toBe(404)
    expect(
      (await release(request, clubB.adminToken, String(adultSignUp.body?.id), String(adultSignUp.body?.updatedAt)))
        .status,
    ).toBe(404)
    // Club A still sees its volunteer.
    expect((await slotAs(request, duties.coordinator.token, occurrence, kiosk.id)).taken).toBe(1)

    // The data export of the volunteer holds their own sign-up with the slot's name.
    const exported = documentOf(await exportPerson(request, admin, duties.adult.personId))
    expect(section(exported, 'duties_signups').rows).toEqual([
      expect.objectContaining({
        id: adultSignUp.body?.id,
        slotName: 'Bufet',
        occurrenceId: occurrence,
        status: 'confirmed',
      }),
    ])

    // The volunteer leaves the club: the future duty is withdrawn, the place freed, the coordinator told.
    const lastDay = calendarDate()
    const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
      data: { personIds: [duties.adult.personId], lastDay },
    })
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const departed = await call(request, 'POST', '/api/people/departures', admin, {
      data: { personIds: [duties.adult.personId], lastDay, previewToken: preview.body?.previewToken },
    })
    expect(departed.status, JSON.stringify(departed.body)).toBe(200)
    expect(
      await dbCount(`select count(*) from duties_signups where id = $1 and status = 'withdrawn' and active = false`, [
        adultSignUp.body?.id,
      ]),
    ).toBe(1)
    expect((await slotAs(request, duties.coordinator.token, occurrence, kiosk.id)).taken).toBe(0)
    await expect
      .poll(async () => dutyNoticeTypes(request, duties.coordinator.token), { timeout: 30_000 })
      .toContain('duties.volunteer_left')

    // The erasure deletes the volunteer's sign-ups.
    // Erasure needs the account closed (`account_open`), which needs nothing active today: the test moves the ends
    // the departure wrote (today, the earliest last day) to yesterday.
    await withClient(async (client) => {
      for (const table of ['groups_memberships', 'people_role_assignments']) {
        await client.query(
          `update ${table} set valid_to = current_date - 1 where person_id = $1 and valid_to is not null`,
          [duties.adult.personId],
        )
      }
    })
    const closedAccount = await call(request, 'DELETE', `/api/people/persons/${duties.adult.personId}/account`, admin)
    expect(closedAccount.status, JSON.stringify(closedAccount.body)).toBe(204)
    const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
      data: { subjectPersonId: duties.adult.personId, requesterKind: 'self', erasure: true, note: 'Pismo' },
    })
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
    const person = await call<{ updatedAt?: string }>(
      request,
      'GET',
      `/api/people/persons/${duties.adult.personId}`,
      admin,
    )
    const anonymized = await call(request, 'POST', `/api/people/persons/${duties.adult.personId}/anonymize`, admin, {
      data: { requestId: String(recorded.body?.id), confirmLastName: 'Dorosły' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(person.body?.updatedAt) },
    })
    expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
    expect(await dbCount('select count(*) from duties_signups where person_id = $1', [duties.adult.personId])).toBe(0)

    // The 13-month purge: the slot that ended 14 months ago goes with its sign-up; the one of 12 months ago stays.
    await withClient(async (client) => {
      for (const [id, months] of [
        [old.id, 14],
        [recent.id, 12],
      ] as const) {
        await client.query(
          `update duties_slots set starts_at = now() - make_interval(months => $2) - interval '1 hour', ends_at = now() - make_interval(months => $2) where id = $1`,
          [id, months],
        )
        await client.query(
          `update duties_signups set slot_starts_at = now() - make_interval(months => $2) - interval '1 hour', slot_ends_at = now() - make_interval(months => $2) where slot_id = $1`,
          [id, months],
        )
      }
    })
    await runDutiesDaily(club, mercato)
    await expect
      .poll(() => dbCount('select count(*) from duties_slots where id = $1', [old.id]), { timeout: 60_000 })
      .toBe(0)
    expect(await dbCount('select count(*) from duties_signups where slot_id = $1', [old.id])).toBe(0)
    expect(await dbCount('select count(*) from duties_slots where id = $1', [recent.id])).toBe(1)
    expect(await dbCount('select count(*) from duties_signups where slot_id = $1', [recent.id])).toBe(1)
    expect(await dbCount('select count(*) from duties_slots where id = $1', [kiosk.id])).toBe(1)
  } finally {
    await club.cleanup()
  }
})

// #1217 (*Transitions*, "Volunteer leaves the group or club"): a volunteer who left the slot's group without a departure
// and a guardian whose guardianship of the group's child ended are reported to the section's coordinator by the next
// daily job, once per sign-up; a guardian still eligible is not; the sign-ups stay as they were, and a rerun sends nothing.
test('TEST-VD08 the daily job reports volunteers who lost eligibility once and keeps their sign-ups', async ({
  request,
}) => {
  const club = await createClub(request, 'test-vd08-lost-eligibility')
  try {
    const duties = await dutiesClubFor(request, club)
    const { occurrence } = duties
    const kiosk = await slotOn(request, duties.coach.token, { occurrenceId: occurrence, name: 'Bufet', capacity: 3 })
    const ids: Record<'adult' | 'g1' | 'g2', string> = { adult: '', g1: '', g2: '' }
    for (const who of ['adult', 'g1', 'g2'] as const) {
      const signed = await signUp(request, duties[who].token, kiosk.id)
      expect(signed.status, JSON.stringify(signed.body)).toBe(201)
      ids[who] = String(signed.body?.id)
    }

    // The adult participant leaves Żaki and the guardianship of g2's child ends — no departure of either.
    await withClient(async (client) => {
      await client.query(
        `update groups_memberships set valid_to = current_date - 1 where person_id = $1 and group_id = $2 and valid_to is null`,
        [duties.adult.personId, duties.zaki],
      )
      await client.query(
        `update people_guardianships set valid_to = current_date - 1 where guardian_person_id = $1 and ward_person_id = $2`,
        [duties.g2.personId, duties.c3],
      )
    })

    const reported = () =>
      withClient(async (client) =>
        (
          await client.query<{ source_id: string }>(
            `select source_id from foundation_dispatches where organization_id = $1 and source_type = 'duties:volunteer_ineligible' order by source_id`,
            [club.tenant.organizationId],
          )
        ).rows.map((row) => row.source_id),
      )
    const finishedAt = async () =>
      (
        await dbRow<{ at: string | null }>(
          `select last_finished_at::text as at from foundation_club_jobs where organization_id = $1 and job_key = 'duties:daily'`,
          [club.tenant.organizationId],
        )
      )?.at ?? ''

    const beforeRun = await finishedAt()
    await runDutiesDaily(club, mercato)
    await expect.poll(finishedAt, { timeout: 60_000 }).not.toBe(beforeRun)
    expect(await reported()).toEqual([ids.adult, ids.g2].sort())
    await expect
      .poll(
        async () =>
          (await dutyNoticeTypes(request, duties.coordinator.token)).filter(
            (type) => type === 'duties.volunteer_ineligible',
          ).length,
        { timeout: 30_000 },
      )
      .toBe(2)

    // The sign-ups stay as they were: the coordinator decides.
    for (const id of Object.values(ids)) {
      expect(
        await dbCount(`select count(*) from duties_signups where id = $1 and status = 'confirmed' and active = true`, [
          id,
        ]),
      ).toBe(1)
    }
    expect((await slotAs(request, duties.coordinator.token, occurrence, kiosk.id)).taken).toBe(3)

    // A rerun reports nobody again.
    const firstRun = await finishedAt()
    await runDutiesDaily(club, mercato)
    await expect.poll(finishedAt, { timeout: 60_000 }).not.toBe(firstRun)
    expect(await reported()).toEqual([ids.adult, ids.g2].sort())
    expect(
      (await dutyNoticeTypes(request, duties.coordinator.token)).filter(
        (type) => type === 'duties.volunteer_ineligible',
      ),
    ).toHaveLength(2)
  } finally {
    await club.cleanup()
  }
})
