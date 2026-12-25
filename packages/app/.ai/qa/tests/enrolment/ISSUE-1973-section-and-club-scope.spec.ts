import { expect, test, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, createActivity, getOccurrence, moveOccurrence } from '../_fixtures/activities'
import { familyFor, sessionsOf } from '../_fixtures/attendance'
import { assignRole, calendarDate, call, createClub, signInAs, uniqueSuffix, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { emailsTo } from '../_fixtures/communication'
import { publicCall } from '../_fixtures/declaration-links'
import {
  applicationIn,
  applicationStatus,
  childApplication,
  confirmedApplication,
  createGroup,
  decideApplication,
  openApplications,
  publicApplicationsApi,
} from '../_fixtures/enrolment'

// ISSUE-1973 (section sign-up form spec AC-J06, REQ-J10, BR-J5; AC-J05, REQ-J09, DD-J07; test coverage review #1960):
// (1) a coordinator decides only the own section's applications. The coordinator of another section of the same club
// gets 404 (like an unknown id) on reject, waiting, accept, trial propose and trial withdraw of a section A
// application, sent with a valid body and the current `updatedAt`, and the stored row is unchanged. The trial mark
// (`PUT /api/enrolment/trials/{id}`) is a coach's feature (`enrolment.trials.mark`): a section B coordinator without it
// is refused by the feature check (403), and a section B coordinator who also coaches a section B group gets 404; the
// row is unchanged either way. The same calls then succeed for section A's coach and coordinator (the bodies were
// valid). (2) A live status token of a club B application — the same token withdraws it — sent under club A's slug
// answers 410 `token_link_expired` for both status and withdraw and changes nothing; under club B's slug it still shows
// the application and withdraws it.
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

const trialApi = (id: string) => `/api/enrolment/applications/${id}/trial`

/** The stored application row as it is (encrypted columns included), so any write shows up as a difference. */
function storedRow(club: Club, id: string): Promise<Record<string, unknown> | undefined> {
  return withClient(async (client) => {
    const { rows } = await client.query('select * from enrolment_applications where organization_id = $1 and id = $2', [
      club.tenant.organizationId,
      id,
    ])
    return rows[0]
  })
}

async function updatedAtOf(request: APIRequestContext, club: Club, id: string): Promise<string> {
  const detail = await call<{ updatedAt?: string }>(
    request,
    'GET',
    `/api/enrolment/applications/${id}`,
    club.adminToken,
  )
  expect(detail.status, JSON.stringify(detail.body)).toBe(200)
  return String(detail.body?.updatedAt)
}

test('ISSUE-1973 another section coordinator cannot decide; a club B status link does nothing under club A', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1973-club-a')
  const other = await createClub(request, 'issue-1973-club-b')
  try {
    const admin = club.adminToken
    const tag = uniqueSuffix()
    const clubSlug = `i1973-${tag}`
    const sectionSlug = `akademia-${tag}`
    const family = await familyFor(request, club)
    await openApplications(request, club, { clubSlug, sectionId: family.academy, sectionSlug, groupIds: [family.zaki] })

    // A session of Żaki starting in 25 minutes: still ahead for a trial proposal, and its trial marks already open.
    const activity = await createActivity(request, admin, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening Żaków',
      type: 'training',
      coachPersonId: family.coach.personId,
      startsOn: addDays(calendarDate(), 1),
      startTime: '17:00',
      endTime: '18:00',
    })
    const session = (await sessionsOf(request, club, activity.id)).at(0)?.id
    if (!session) throw new Error('[test] the activity has no session')
    const current = await getOccurrence(request, admin, session)
    const startAt = new Date(Date.now() + 25 * 60_000)
    const moved = await moveOccurrence(
      request,
      admin,
      session,
      { startAt: startAt.toISOString(), endAt: new Date(startAt.getTime() + 60 * 60_000).toISOString() },
      current.body?.updatedAt,
    )
    expect(moved.status, JSON.stringify(moved.body)).toBe(200)

    // A section A (academy) application that wants a trial.
    await confirmedApplication(
      clubSlug,
      sectionSlug,
      childApplication(`anna-${tag}@example.test`, { groupId: family.zaki, chooseForUs: false }),
    )
    const ola = await applicationIn(request, admin, 'new', 'Ola Nowak')
    expect(ola?.sectionId).toBe(family.academy)
    const olaId = String(ola?.id)

    // --- (1) The pool section's coordinator decides nothing of it ---
    const outsider = family.poolCoordinator.token
    const before = await storedRow(club, olaId)
    expect(before?.state).toBe('new')
    let updatedAt = await updatedAtOf(request, club, olaId)
    const decisions = {
      reject: await decideApplication(request, outsider, olaId, 'reject', { reason: 'Brak miejsc', updatedAt }),
      waiting: await decideApplication(request, outsider, olaId, 'waiting', { groupId: family.zaki, updatedAt }),
      accept: await decideApplication(request, outsider, olaId, 'accept', {
        groupId: family.zaki,
        startDay: calendarDate(),
        updatedAt,
      }),
      proposeTrial: await call(request, 'POST', trialApi(olaId), outsider, {
        data: { occurrenceId: session, updatedAt },
      }),
    }
    for (const [action, answer] of Object.entries(decisions)) {
      expect(answer.status, `${action}: ${JSON.stringify(answer.body)}`).toBe(404)
      expect((answer.body as { code?: string } | null)?.code, action).toBe('application_not_found')
    }
    expect(await storedRow(club, olaId)).toEqual(before)

    // The administrator proposes the session: the application is in trial.
    const proposed = await call<{ state?: string; updatedAt?: string }>(request, 'POST', trialApi(olaId), admin, {
      data: { occurrenceId: session, updatedAt },
    })
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(200)
    expect(proposed.body?.state).toBe('trial')
    const inTrial = await storedRow(club, olaId)
    expect(inTrial).toMatchObject({ state: 'trial', trial_occurrence_id: session, trial_outcome: null })
    updatedAt = await updatedAtOf(request, club, olaId)

    const withdrawn = await call(request, 'DELETE', trialApi(olaId), outsider, { data: { updatedAt } })
    expect(withdrawn.status, JSON.stringify(withdrawn.body)).toBe(404)
    expect((withdrawn.body as { code?: string } | null)?.code).toBe('application_not_found')
    // The trial mark is a coach's feature, which a coordinator alone does not hold.
    const markData = { data: { outcome: 'present', updatedAt } }
    const featureRefused = await call(request, 'PUT', `/api/enrolment/trials/${olaId}`, outsider, markData)
    expect(featureRefused.status, JSON.stringify(featureRefused.body)).toBe(403)

    // The pool group's instructor becomes the pool section's coordinator too: the feature is there, the scope is not.
    await assignRole(request, admin, {
      personId: family.instructor.personId,
      role: 'coordinator',
      sectionId: family.pool,
      validFrom: '2020-01-01',
    })
    await expect
      .poll(
        async () => {
          const users = await call<{ items?: { id: string; roles?: string[] }[] }>(
            request,
            'GET',
            `/api/auth/users?id=${family.instructor.userId}`,
            club.superToken,
          )
          return users.body?.items?.find((item) => item.id === family.instructor.userId)?.roles ?? []
        },
        { timeout: 20_000 },
      )
      .toEqual(expect.arrayContaining(['vereino_coach', 'vereino_coordinator']))
    const coachingOutsider = await signInAs(request, club, family.instructor.userId, family.instructor.email)
    const scopeRefused = await call(request, 'PUT', `/api/enrolment/trials/${olaId}`, coachingOutsider, markData)
    expect(scopeRefused.status, JSON.stringify(scopeRefused.body)).toBe(404)
    expect((scopeRefused.body as { code?: string } | null)?.code).toBe('application_not_found')
    const withdrawnByCoordinatorCoach = await call(request, 'DELETE', trialApi(olaId), coachingOutsider, {
      data: { updatedAt },
    })
    expect(withdrawnByCoordinatorCoach.status, JSON.stringify(withdrawnByCoordinatorCoach.body)).toBe(404)
    expect(await storedRow(club, olaId)).toEqual(inTrial)

    // The same bodies work for section A's coach and coordinator.
    const marked = await call<{ updatedAt?: string }>(
      request,
      'PUT',
      `/api/enrolment/trials/${olaId}`,
      family.coach.token,
      markData,
    )
    expect(marked.status, JSON.stringify(marked.body)).toBe(200)
    const insider = family.academyCoordinator.token
    const back = await call<{ state?: string; updatedAt?: string }>(request, 'DELETE', trialApi(olaId), insider, {
      data: { updatedAt: marked.body?.updatedAt },
    })
    expect(back.status, JSON.stringify(back.body)).toBe(200)
    expect(back.body?.state).toBe('new')
    const rejected = await decideApplication(request, insider, olaId, 'reject', {
      reason: 'Brak miejsc',
      updatedAt: back.body?.updatedAt,
    })
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200)
    expect((await storedRow(club, olaId))?.state).toBe('rejected')

    // --- (2) A club B status link under club A's slug ---
    const otherSlug = `i1973-b-${tag}`
    const otherSectionSlug = `szachy-${tag}`
    const otherSection = await createStructure(request, other.adminToken, 'sections', { name: 'Szachy' })
    const otherGroup = await createGroup(request, other.adminToken, {
      sectionId: otherSection,
      name: 'Skoczki',
      kind: 'class_group',
    })
    await openApplications(request, other, {
      clubSlug: otherSlug,
      sectionId: otherSection,
      sectionSlug: otherSectionSlug,
      groupIds: [otherGroup],
    })
    const piotr = `piotr-${tag}@example.test`
    const { statusToken } = await confirmedApplication(
      otherSlug,
      otherSectionSlug,
      childApplication(piotr, { participantFirstName: 'Piotr', participantLastName: 'Wieża' }),
    )
    const piotrApplication = await applicationIn(request, other.adminToken, 'new', 'Piotr Wieża')
    const piotrId = String(piotrApplication?.id)
    const otherBefore = await storedRow(other, piotrId)
    expect(otherBefore?.state).toBe('new')

    const foreignStatus = await applicationStatus(clubSlug, statusToken)
    expect(foreignStatus.status, foreignStatus.text).toBe(410)
    expect(foreignStatus.body?.code).toBe('token_link_expired')
    const foreignWithdraw = await publicCall('POST', publicApplicationsApi(clubSlug, 'withdraw'), {
      token: statusToken,
    })
    expect(foreignWithdraw.status, foreignWithdraw.text).toBe(410)
    expect(foreignWithdraw.body?.code).toBe('token_link_expired')
    expect(await storedRow(other, piotrId)).toEqual(otherBefore)
    expect(emailsTo(piotr, 'Application withdrawn')).toHaveLength(0)

    // Under club B's slug the same token still shows the application and withdraws it.
    const ownStatus = await applicationStatus(otherSlug, statusToken)
    expect(ownStatus.status, ownStatus.text).toBe(200)
    expect(ownStatus.body).toMatchObject({ state: 'new', sectionName: 'Szachy', canWithdraw: true })
    const ownWithdraw = await publicCall('POST', publicApplicationsApi(otherSlug, 'withdraw'), { token: statusToken })
    expect(ownWithdraw.status, ownWithdraw.text).toBe(200)
    expect((await storedRow(other, piotrId))?.state).toBe('withdrawn')
    await expect.poll(() => emailsTo(piotr, 'Application withdrawn').length).toBe(1)
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})
