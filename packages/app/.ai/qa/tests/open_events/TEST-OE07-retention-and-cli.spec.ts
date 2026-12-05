import { expect, test } from '@playwright/test'
import { zoneInstant } from '../_fixtures/activities'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, createClub, uniqueSuffix } from '../_fixtures/club'
import {
  confirmToken,
  confirmedEntry,
  decideEntry,
  entrantData,
  entryRows,
  entryStatus,
  entryTitled,
  linkCount,
  openEventWithSignup,
  runOpenEventsJob,
  standingsCount,
  statsRows,
  submitEntry,
  teamEntry,
  withdrawEntry,
} from '../_fixtures/open-events'

// TEST-OE07 (open tournaments spec phase 2, E37-S03 #1112; REQ-OE16, R27, R28, DD-OE14, AC-OE07): unconfirmed entries go
// after 24 hours and entrant data 30 days after the event. With the clock moved through `--now`: the hourly job keeps an
// unconfirmed entry younger than 24 hours and deletes it after; the operator CLI `open_events entrant-data` finds an
// entrant's entries by e-mail (decrypted) and with `--erase` deletes them and their links at once (the status link then
// answers 410); the daily job keeps the entries until 30 days after the event ends, then writes the counts per category
// (`open_events_category_stats`: confirmed, accepted, withdrawn — no name) and deletes every entry and link. Phase 4
// (#1114): the accepted team was checked in with 9 players and placed first in published standings; the counts keep
// the 9 players checked in, and the standings rows go with the entries.
test.describe.configure({ timeout: 360_000 })
test.use({ timezoneId: 'Europe/Warsaw' })

test('TEST-OE07 retention of unconfirmed and ended entries, and the entrant data CLI', async ({ request }) => {
  const club = await createClub(request, 'test-oe07')
  try {
    const admin = club.adminToken
    const event = await openEventWithSignup(request, club, {
      slugPrefix: 'oe07',
      categories: [{ name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, feeStandard: 15000 }],
    })
    const category = event.categories[0].id
    const tag = uniqueSuffix()

    // Three entries: one left unconfirmed, one accepted, one withdrawn by its entrant, one to be erased.
    const lazy = `lazy-${tag}@example.test`
    expect((await submitEntry(event.clubSlug, event.eventSlug, teamEntry(category, lazy))).status).toBe(202)
    await confirmToken(lazy)
    const keeper = `keeper-${tag}@example.test`
    await confirmedEntry(event.clubSlug, event.eventSlug, teamEntry(category, keeper, { teamName: `Keeper ${tag}` }))
    const kept = await entryTitled(request, admin, event.clubEventId, `Keeper ${tag}`)
    expect((await decideEntry(request, admin, String(kept?.id), 'accept', { updatedAt: kept?.updatedAt })).status).toBe(
      200,
    )
    const leaver = `leaver-${tag}@example.test`
    const left = await confirmedEntry(event.clubSlug, event.eventSlug, teamEntry(category, leaver))
    expect((await withdrawEntry(event.clubSlug, left.statusToken)).status).toBe(200)
    const asker = `asker-${tag}@example.test`
    const asked = await confirmedEntry(
      event.clubSlug,
      event.eventSlug,
      teamEntry(category, asker, { teamName: `Asker ${tag}` }),
    )
    expect((await entryRows(club)).map((row) => row.state).sort()).toEqual([
      'accepted',
      'new',
      'unconfirmed',
      'withdrawn',
    ])

    // R27: kept under 24 hours, deleted after.
    const now = Date.now()
    expect(runOpenEventsJob(club, 'expire-unconfirmed', new Date(now + 23 * 3_600_000).toISOString()).deleted).toBe(0)
    expect(runOpenEventsJob(club, 'expire-unconfirmed', new Date(now + 25 * 3_600_000).toISOString()).deleted).toBe(1)
    expect((await entryRows(club)).map((row) => row.state)).not.toContain('unconfirmed')

    // The CLI: the entrant's entries by e-mail, decrypted; `--erase` deletes them and their links at once.
    const found = entrantData(club, asker) as { entries?: { teamName: string; email: string; state: string }[] }
    expect(found.entries).toEqual([expect.objectContaining({ teamName: `Asker ${tag}`, email: asker, state: 'new' })])
    expect((entrantData(club, `nobody-${tag}@example.test`) as { entries?: unknown[] }).entries).toEqual([])
    const erased = entrantData(club, asker, true)
    expect(erased).toMatchObject({ deleted: 1 })
    expect((await entryStatus(event.clubSlug, asked.statusToken)).status).toBe(410)
    expect((entrantData(club, asker) as { entries?: unknown[] }).entries).toEqual([])

    // Phase 4 (#1114): the kept team arrived with 9 players and won; its standings are published.
    await withClient(async (client) => {
      await client.query(
        `update open_events_entries set checked_in_at = now(), checked_in_players = 9 where organization_id = $1 and id = $2`,
        [club.tenant.organizationId, kept?.id],
      )
    })
    const standings = await call(request, 'PUT', `/api/open_events/categories/${category}/standings`, admin, {
      data: { places: [{ entryId: kept?.id, place: 1 }], published: true, updatedAt: null },
    })
    expect(standings.status, JSON.stringify(standings.body)).toBe(200)
    expect(await standingsCount(club)).toBe(1)

    // R28: kept until 30 days after the event ends, then counted and deleted.
    const end = new Date(zoneInstant(event.day, '16:00')).getTime()
    const early = runOpenEventsJob(club, 'daily', new Date(end + 29 * 86_400_000).toISOString())
    expect(early.retired).toBe(0)
    expect(await entryRows(club)).toHaveLength(2)
    const late = runOpenEventsJob(club, 'daily', new Date(end + 31 * 86_400_000).toISOString())
    expect(late.retired).toBe(2)
    expect(await entryRows(club)).toHaveLength(0)
    expect(await linkCount(club)).toBe(0)
    expect(await statsRows(club)).toEqual([
      expect.objectContaining({
        category_id: category,
        entries_confirmed: 2,
        entries_accepted: 1,
        entries_withdrawn: 1,
        players_checked_in: 9,
      }),
    ])
    expect(await standingsCount(club)).toBe(0)
    // A rerun deletes nothing more and keeps the counts.
    expect(runOpenEventsJob(club, 'daily', new Date(end + 32 * 86_400_000).toISOString()).retired).toBe(0)
    expect(await statsRows(club)).toHaveLength(1)
  } finally {
    await club.cleanup()
  }
})
