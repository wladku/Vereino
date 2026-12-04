import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { expectNoPageOverflow, scanInColorSchemes } from '../_fixtures/axe'
import { createClub, uniqueSuffix } from '../_fixtures/club'
import { awaitEmails } from '../_fixtures/communication'
import { publicCall } from '../_fixtures/declaration-links'
import {
  CONFIRM_SUBJECT,
  boardApi,
  childEntry,
  confirmToken,
  entryRows,
  formApi,
  listEntries,
  openEventWithSignup,
  submitApi,
  submitEntry,
  teamEntry,
} from '../_fixtures/open-events'
import { uiText } from '../_fixtures/ui-text'

// TEST-OE02 (open tournaments spec phase 2, E37-S03 #1112; REQ-OE03, REQ-OE04, REQ-OE05, AC-OE02, AC-OE03): a team and
// a guardian sign up without an account with exactly the fields of BR-OE1/BR-OE2. Through the API: the form shows the
// categories without counts; a team entry and a child's entry answer 202 and store an `unconfirmed` row with the names
// encrypted at rest and nothing in the organiser's list; a birth year outside the category answers 422
// `birth_year_out_of_range`, a team in an individual category 422 `entry_kind_mismatch`, a member tier for a team 422
// `fee_tier_invalid`, a partner tier outside the event's list 422 `partner_club_invalid`; a filled honeypot 422
// `entry_refused`; the same team sent twice creates no second row (a new confirmation e-mail instead); the sixth entry
// from one address within the hour 429 (the foundation's opt-in test limiter); an event with 300 open entries refuses
// the next with 422 `event_entry_cap`. In the browser at 375 px, in en and pl, light and dark, axe clean without
// sideways scroll: the public event page shows "Sign up", the form takes a team entry and says the e-mail is on its way.
// The production flag (`OPEN_EVENTS_SIGNUP_PRODUCTION`) is a start-up setting; its rule is unit-tested
// (`signupAllowedOnInstance`).
test.describe.configure({ timeout: 600_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-OE02 a team and a guardian sign up with the fields of BR-OE1/BR-OE2; abuse is refused', async ({
  page,
  request,
}, testInfo) => {
  const club = await createClub(request, 'test-oe02')
  try {
    const admin = club.adminToken
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe02',
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, places: 12, feeStandard: 15000 },
        {
          name: 'Trening otwarty 2014–2016',
          kind: 'individual',
          birthYearFrom: 2014,
          birthYearTo: 2016,
          feeStandard: 3000,
          feeMember: 0,
        },
      ],
    })
    const [teams, open] = event.categories
    const partner = event.partnerClubs[0]
    const tag = uniqueSuffix()

    const form = await publicCall('GET', formApi(event.clubSlug, event.eventSlug))
    expect(form.status, form.text).toBe(200)
    expect((form.body?.categories as { full: boolean }[]).map((category) => category.full)).toEqual([false, false])
    expect(form.text).not.toContain('"taken"')
    expect(form.body?.partnerClubs).toEqual([{ id: partner.id, name: partner.name }])

    // A team (partner tier) and a child: 202 and unconfirmed rows; the organiser sees nothing yet.
    const coach = `coach-${tag}@example.test`
    const team = teamEntry(teams.id, coach, {
      teamName: `Orlik ${tag}`,
      feeTierClaim: 'partner',
      partnerClubId: partner.id,
    })
    const sent = await submitEntry(event.clubSlug, event.eventSlug, team)
    expect(sent.status, sent.text).toBe(202)
    expect(sent.body).toEqual({ status: 'pending_confirmation' })
    const mother = `mother-${tag}@example.test`
    const child = await submitEntry(
      event.clubSlug,
      event.eventSlug,
      childEntry(open.id, mother, { childLastName: `Nowak${tag}`, feeTierClaim: 'member' }),
    )
    expect(child.status, child.text).toBe(202)
    const rows = await entryRows(club)
    expect(rows.map((row) => row.state)).toEqual(['unconfirmed', 'unconfirmed'])
    // Names and contacts are encrypted at rest; the team name is plain (published later, BR-OE9).
    expect(rows.map((row) => row.contact_email)).not.toContain(coach)
    expect(rows.map((row) => row.team_name)).toContain(`Orlik ${tag}`)
    const list = await listEntries(request, admin, { clubEventId: event.clubEventId })
    expect(list.status, JSON.stringify(list.body)).toBe(200)
    expect(list.body?.total).toBe(0)
    // … not even when asked for by state: `unconfirmed` is no filter value of the organiser's list.
    const unconfirmed = await listEntries(request, admin, { clubEventId: event.clubEventId, state: 'unconfirmed' })
    expect(unconfirmed.status, JSON.stringify(unconfirmed.body)).toBe(400)
    const confirmMail = await awaitEmails(coach, CONFIRM_SUBJECT)
    expect(confirmMail[0].links.some((href) => href.includes(`/p/${event.clubSlug}/entries/confirm/`))).toBe(true)

    // Field rules.
    const refusals: [Record<string, unknown>, string][] = [
      [childEntry(open.id, `old-${tag}@example.test`, { birthYear: 2012 }), 'birth_year_out_of_range'],
      [teamEntry(open.id, `kind-${tag}@example.test`), 'entry_kind_mismatch'],
      [teamEntry(teams.id, `member-${tag}@example.test`, { feeTierClaim: 'member' }), 'fee_tier_invalid'],
      [
        teamEntry(teams.id, `partner-${tag}@example.test`, { feeTierClaim: 'partner', partnerClubId: open.id }),
        'partner_club_invalid',
      ],
    ]
    for (const [body, code] of refusals) {
      const refused = await submitEntry(event.clubSlug, event.eventSlug, body)
      expect(refused.status, refused.text).toBe(422)
      expect(refused.body?.code).toBe(code)
    }
    const missing = await submitEntry(event.clubSlug, event.eventSlug, { ...team, playersCount: 61 })
    expect(missing.status, missing.text).toBe(422)
    expect(Object.keys((missing.body?.fieldErrors ?? {}) as Record<string, string>)).toContain('playersCount')

    // The honeypot.
    const bot = await submitEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(teams.id, `bot-${tag}@example.test`, { website: 'http://spam.example' }),
    )
    expect(bot.status, bot.text).toBe(422)
    expect(bot.body?.code).toBe('entry_refused')

    // The same team twice: no second row, a second confirmation e-mail.
    const repeated = await submitEntry(event.clubSlug, event.eventSlug, team)
    expect(repeated.status, repeated.text).toBe(202)
    expect(await entryRows(club)).toHaveLength(2)
    expect(await awaitEmails(coach, CONFIRM_SUBJECT, 2)).toHaveLength(2)
    const second = await confirmToken(coach, 2)
    expect(second).toBeTruthy()

    // The same new team sent four times at once (#1133): every answer is the uniform 202, one row is stored (a loser
    // of the live-entry index takes the duplicate path instead of a 500).
    const racer = teamEntry(teams.id, `race-${tag}@example.test`, { teamName: `Race ${tag}` })
    const raced = await Promise.all(
      Array.from({ length: 4 }, () => submitEntry(event.clubSlug, event.eventSlug, racer)),
    )
    expect(
      raced.map((result) => result.status),
      raced.map((result) => result.text).join('\n'),
    ).toEqual([202, 202, 202, 202])
    expect((await entryRows(club)).filter((row) => row.team_name === `Race ${tag}`)).toHaveLength(1)

    // Five entries an hour per address; the sixth answers 429.
    const flood = `flood-${tag}@example.test`
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const result = await publicCall(
        'POST',
        submitApi(event.clubSlug, event.eventSlug),
        teamEntry(teams.id, flood, { teamName: `Flood ${String(index)} ${tag}` }),
        { 'x-om-test-rate-limit': 'on' },
      )
      statuses.push(result.status)
    }
    expect(statuses).toEqual([202, 202, 202, 202, 202, 429])

    // The entry cap: 300 open entries of the event refuse the next one.
    const live = (await entryRows(club)).length
    await withClient(async (client) => {
      await client.query(
        `insert into open_events_entries
           (id, organization_id, tenant_id, created_at, updated_at, open_event_id, category_id, kind, state, source,
            team_name, club_name, players_count, entrant_key, email_key, fee_tier_claim, locale, rules_accepted_at,
            privacy_acknowledged_at, contact_first_name, contact_last_name, contact_email, contact_phone)
         select gen_random_uuid(), e.organization_id, e.tenant_id, now(), now(), e.open_event_id, e.category_id, e.kind,
                'unconfirmed', 'form', 'Cap ' || n, e.club_name, e.players_count, 'cap-' || n || '-' || e.entrant_key,
                e.email_key, e.fee_tier_claim, e.locale, now(), now(), e.contact_first_name, e.contact_last_name,
                e.contact_email, e.contact_phone
           from (select * from open_events_entries where organization_id = $1 and kind = 'team' limit 1) e,
                generate_series(1, $2::int) n`,
        [club.tenant.organizationId, 300 - live],
      )
    })
    const capped = await submitEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(teams.id, `cap-${tag}@example.test`, { teamName: `Cap team ${tag}` }),
    )
    expect(capped.status, capped.text).toBe(422)
    expect(capped.body?.code).toBe('event_entry_cap')
    await withClient((client) =>
      client.query(`delete from open_events_entries where organization_id = $1 and team_name like 'Cap %'`, [
        club.tenant.organizationId,
      ]),
    )

    // The board: sign-up open (the button shows on the public page).
    const board = await publicCall('GET', boardApi(event.clubSlug, event.eventSlug))
    expect(board.body?.signupState).toBe('open')

    // The browser at 375 px, en and pl: the public page's "Sign up" button and the form.
    await page.setViewportSize({ width: 375, height: 812 })
    const violations: Record<string, unknown> = {}
    for (const locale of ['en', 'pl'] as const) {
      await page
        .context()
        .addCookies([{ name: 'locale', value: locale, url: process.env.BASE_URL || 'http://localhost:3000' }])
      await page.goto(`/p/${event.clubSlug}/events/${event.eventSlug}`)
      const button = page.getByTestId('open-event-signup-button')
      await expect(button).toBeVisible()
      await expect(button).toHaveText(uiText('open_events.public.signUp'))
      await button.click()
      await expect(page.getByTestId('open-event-signup-form')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      Object.assign(
        violations,
        await scanInColorSchemes(page, testInfo, `P-OE2 form (${locale})`, async () => {
          await expect(page.getByTestId('open-event-signup-form')).toBeVisible()
        }),
      )
      await page.locator(`[data-testid="open-event-signup-category"][data-category-id="${teams.id}"]`).click()
      await page.getByTestId('open-event-signup-next').click()
      await expect(page.locator('[name="teamName"]')).toBeVisible()
      const name = `Browser ${locale} ${tag}`
      await page.locator('[name="teamName"]').fill(name)
      await page.locator('[name="clubName"]').fill('KS Przeglądarka')
      await page.locator('[name="contactFirstName"]').fill('Jan')
      await page.locator('[name="contactLastName"]').fill('Kowalski')
      await page.locator('[name="email"]').fill(`browser-${locale}-${tag}@example.test`)
      await page.locator('[name="phone"]').fill('603 456 789')
      await page.locator('[name="playersCount"]').fill('9')
      await page.locator('[name="rulesAccepted"]').check()
      await page.locator('[name="privacyAcknowledged"]').check()
      await page.getByTestId('open-event-signup-submit').click()
      await expect(page.getByTestId('open-event-signup-sent')).toBeVisible()
      await expectNoPageOverflow(page, 375)
      expect((await entryRows(club)).map((row) => row.team_name)).toContain(name)
    }
    expect(violations).toEqual({})
  } finally {
    await club.cleanup()
  }
})
