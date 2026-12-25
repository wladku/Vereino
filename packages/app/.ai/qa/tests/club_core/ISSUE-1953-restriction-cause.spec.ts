import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { signInBrowserContext } from '../_fixtures/auth'
import { calendarDate } from '../_fixtures/club'
import { updateClubSettings } from '../_fixtures/members'
import {
  clubAccessStateOf,
  createCliClub,
  removeCliClub,
  setAccessStateAsJob,
  signInWithNewPassword,
  type CliClub,
} from '../_fixtures/pilot-register'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1953 (#1953): the club access state carries the cause of a restriction. A writer's club job runs
// `club_core.access_state.set` (through a probe: no writer sends `payment_overdue` yet) with a `payment_overdue`
// restriction on a paid club without a term end: the cause is stored, `GET /api/club_core/access-state` returns it,
// the grace notice goes out without a term end under its own template and dispatch key, and the panel banner shows the
// overdue-payment texts. The enforcement is the stage's, whatever the cause: a read-only stage refuses the
// administrator's save. The same restriction without a cause is a new restriction with the cause `pilot_ended`, which
// sends nothing without a term end; a row stored without a cause (before #1953) reads as `pilot_ended`. The runner's
// app and the probe run with the restriction switch on and the allow flag.
test.describe.configure({ timeout: 300_000 })

const ACTIVE = { VEREINO_PILOT_LAPSE_RULE: 'on', VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION: '1' }

async function storedCause(club: CliClub): Promise<{ stage: string | null; cause: string | null }[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ stage: string | null; cause: string | null }>(
      `select restriction_stage as stage, restriction_cause as cause
         from club_core_access_states
        where tenant_id = $1 and organization_id = $2 and deleted_at is null`,
      [club.tenantId, club.organizationId],
    )
    return rows
  })
}

async function noticeDispatches(club: CliClub): Promise<{ template_id: string; idempotency_key: string }[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ template_id: string; idempotency_key: string }>(
      `select template_id, idempotency_key from foundation_dispatches
        where organization_id = $1 and source_module = 'club_core' and source_type = 'club_core:access_state'
        order by idempotency_key`,
      [club.organizationId],
    )
    return rows
  })
}

test('ISSUE-1953 a restriction carries its cause: payment_overdue texts, unchanged enforcement, a missing cause is pilot_ended', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000)
  const club = createCliClub('as03')
  try {
    const admin = await signInWithNewPassword(request, club.adminUserId, club.email)
    const today = calendarDate(0, 'Europe/Warsaw')
    const dates = { startedOn: today, readOnlyFrom: calendarDate(14), deletionDate: calendarDate(104) }
    const paid = {
      status: 'paid',
      termEndsOn: null,
      firstPaidMonth: null,
      priceGuaranteedUntil: null,
      contactEmail: 'office@example.org',
    }

    // An overdue payment: stored, read back, the grace notice sent without a term end under its own template and key.
    const overdue = setAccessStateAsJob(
      club,
      { source: 'qa_writer', state: { ...paid, restriction: { stage: 'grace', cause: 'payment_overdue', ...dates } } },
      ACTIVE,
    )
    expect(overdue, JSON.stringify(overdue)).toMatchObject({ ok: true, changed: true })
    expect(overdue.notices).toEqual([{ kind: 'grace', recipients: 1 }])
    expect(await storedCause(club)).toEqual([{ stage: 'grace', cause: 'payment_overdue' }])
    expect(await clubAccessStateOf(request, admin.token)).toMatchObject({
      status: 'paid',
      termEndsOn: null,
      banner: null,
      restrictionStage: 'grace',
      restrictionCause: 'payment_overdue',
      readOnlyFrom: dates.readOnlyFrom,
      deletionDate: dates.deletionDate,
    })
    expect(await noticeDispatches(club)).toEqual([
      {
        template_id: 'club_core.access_payment_overdue',
        idempotency_key: `payment-overdue:${club.organizationId}:${today}:grace`,
      },
    ])

    // The panel banner names the overdue payment, not the pilot.
    await signInBrowserContext(page.request, club.email, admin.password)
    await page.goto('/backend/club/settings')
    const banner = page.getByTestId('pilot-register-banner')
    await expect(banner).toBeVisible()
    await expect(banner).toHaveAttribute('data-lapse-stage', 'grace')
    await expect(banner).toHaveAttribute('data-restriction-cause', 'payment_overdue')
    await expect(banner).toContainText(uiText('club_core.access.banner.paymentOverdue.grace.title'))
    await expect(banner).toContainText(uiText('club_core.access.banner.paymentOverdue.restore'))

    // The enforcement is the stage's: read-only refuses the administrator's save, whatever the cause.
    const readOnly = setAccessStateAsJob(
      club,
      {
        source: 'qa_writer',
        state: { ...paid, restriction: { stage: 'read_only', cause: 'payment_overdue', ...dates } },
        notify: false,
      },
      ACTIVE,
    )
    expect(readOnly, JSON.stringify(readOnly)).toMatchObject({ ok: true, changed: true, notices: [] })
    const refused = await updateClubSettings(request, admin.token, { defaultLocale: 'en' })
    expect(refused.status, JSON.stringify(refused.body)).toBe(403)
    expect(refused.body).toMatchObject({ code: 'club_read_only' })

    // Without a cause: a new restriction (`pilot_ended`), which sends nothing without a term end.
    const missing = setAccessStateAsJob(
      club,
      { source: 'qa_writer', state: { ...paid, restriction: { stage: 'grace', ...dates } } },
      ACTIVE,
    )
    expect(missing, JSON.stringify(missing)).toMatchObject({ ok: true, changed: true, notices: [] })
    expect(await storedCause(club)).toEqual([{ stage: 'grace', cause: 'pilot_ended' }])
    expect(await clubAccessStateOf(request, admin.token)).toMatchObject({ restrictionCause: 'pilot_ended' })

    // A row stored before #1953 (no cause) reads as `pilot_ended`.
    await withClient(async (client) => {
      await client.query(`update club_core_access_states set restriction_cause = null where tenant_id = $1`, [
        club.tenantId,
      ])
    })
    expect(await clubAccessStateOf(request, admin.token)).toMatchObject({
      restrictionStage: 'grace',
      restrictionCause: 'pilot_ended',
    })

    const cleared = setAccessStateAsJob(club, { source: 'qa_writer', state: null }, ACTIVE)
    expect(cleared, JSON.stringify(cleared)).toMatchObject({ ok: true, changed: true })
    expect(await clubAccessStateOf(request, admin.token)).toBeNull()
  } finally {
    await removeCliClub(request, club)
  }
})
