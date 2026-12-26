import { expect, test } from '@playwright/test'
import { deleteUserIfExists } from '@open-mercato/core/helpers/integration/authFixtures'
import { getAuthToken } from '../_fixtures/auth'
import { call, calendarDate, type Club } from '../_fixtures/club'
import { signedInStaff } from '../_fixtures/groups'
import { updateClubSettings } from '../_fixtures/members'
import { createCliClub, removeCliClub, setAccessStateAsJob, signInWithNewPassword } from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-2019 (#2019): the refusals of a restricted club name its cause. With a read-only restriction for an overdue
// payment (set through the access state probe of #1953: no writer sends `payment_overdue` yet), the administrator's
// save answers 403 `club_read_only` with the overdue payment text, and a coach's request 403 `club_access_lapsed` with
// the text that access is paused (it never names the payment). With `pilot_ended` both refusals keep the pilot texts.
// The codes and the status never change. The runner's app and the probe run with the restriction switch on and the
// allow flag.
test.describe.configure({ timeout: 300_000 })

/** The `error` text of a refusal's body. */
function errorText(body: unknown): string {
  return String((body as { error?: unknown } | null)?.error)
}

const ACTIVE = { VEREINO_PILOT_LAPSE_RULE: 'on', VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1' }

test('ISSUE-2019 refusals under payment_overdue name the overdue payment, under pilot_ended the pilot', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = createCliClub('ow19')
  const superToken = await getAuthToken(request, 'superadmin')
  const extraUsers: string[] = []
  try {
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    const clubLike = {
      superToken,
      adminToken: admin.token,
      adminUserId: club.adminUserId,
      extraUserIds: [] as string[],
    } as unknown as Club
    const coach = await signedInStaff(request, clubLike, { firstName: 'Rafał', lastName: 'Trener', role: 'coach' })
    extraUsers.push(coach.userId)
    const coachLogin = await signInWithNewPassword(request, coach.userId, coach.email)

    const dates = {
      startedOn: calendarDate(-20, 'Europe/Warsaw'),
      readOnlyFrom: calendarDate(-6, 'Europe/Warsaw'),
      deletionDate: calendarDate(84, 'Europe/Warsaw'),
    }
    const paid = {
      status: 'paid',
      termEndsOn: null,
      firstPaidMonth: null,
      priceGuaranteedUntil: null,
      contactEmail: 'office@example.org',
    }
    const restrict = (cause: 'payment_overdue' | 'pilot_ended') => {
      const result = setAccessStateAsJob(
        club,
        {
          source: 'qa_writer',
          state: { ...paid, restriction: { stage: 'read_only', cause, ...dates } },
          notify: false,
        },
        ACTIVE,
      )
      expect(result, JSON.stringify(result)).toMatchObject({ ok: true, changed: true })
    }
    const refusals = async () => ({
      save: await updateClubSettings(request, admin.token, { defaultLocale: 'en' }),
      read: await call<{ code?: string; error?: string }>(
        request,
        'GET',
        '/api/groups/groups?pageSize=5',
        coachLogin.token,
      ),
    })

    // An overdue payment: the same codes and status, the texts name the payment (administrator) or paused access.
    restrict('payment_overdue')
    const overdue = await refusals()
    expect(overdue.save.status, JSON.stringify(overdue.save.body)).toBe(403)
    expect(overdue.save.body).toMatchObject({ code: 'club_read_only' })
    expect(errorText(overdue.save.body)).toMatch(
      uiText('club_core.errors.club_read_only_payment_overdue', { exact: true }),
    )
    expect(overdue.read.status, JSON.stringify(overdue.read.body)).toBe(403)
    expect(overdue.read.body).toMatchObject({ code: 'club_access_lapsed' })
    expect(errorText(overdue.read.body)).toMatch(
      uiText('club_core.errors.club_access_lapsed_payment_overdue', { exact: true }),
    )

    // A pilot that ended: the texts stay the pilot's.
    restrict('pilot_ended')
    const pilot = await refusals()
    expect(pilot.save.status, JSON.stringify(pilot.save.body)).toBe(403)
    expect(pilot.save.body).toMatchObject({ code: 'club_read_only' })
    expect(errorText(pilot.save.body)).toMatch(uiText('club_core.errors.club_read_only', { exact: true }))
    expect(pilot.read.status, JSON.stringify(pilot.read.body)).toBe(403)
    expect(pilot.read.body).toMatchObject({ code: 'club_access_lapsed' })
    expect(errorText(pilot.read.body)).toMatch(uiText('club_core.errors.club_access_lapsed', { exact: true }))

    const cleared = setAccessStateAsJob(club, { source: 'qa_writer', state: null }, ACTIVE)
    expect(cleared, JSON.stringify(cleared)).toMatchObject({ ok: true, changed: true })
  } finally {
    for (const userId of extraUsers) await deleteUserIfExists(request, superToken, userId)
    await removeCliClub(request, club)
  }
})
