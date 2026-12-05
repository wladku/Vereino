// open_events records of the cross-club isolation guard (#628; open tournaments spec phase 1, TEST-OE08, #1111): the
// public club event of the club_core seed gets sign-up settings with one team category and a partner club. The club
// event id is the `foreign-id` of the member routes, its slug the public probe's foreign event; the partner club's name
// is a marker of the club. Phase 2 (#1112): one team entry is sent and confirmed through the e-mailed link, so it
// reaches the organiser's list; its id is the `foreign-id` of the entry routes (a probe sends it as a token too, which
// is no live link). The entrant's address and the team name are markers of the club.
import { expect } from '@playwright/test'
import { addDays, zoneInstant } from '../activities'
import { uniqueSuffix } from '../club'
import { confirmedEntry, listEntries, teamEntry } from '../open-events'
import type { ModuleSeed } from './seed'

export const seedOpenEvents: ModuleSeed = async ({ seeded, api, request, admin }) => {
  const { refs } = seeded
  const partner = `Partner ${seeded.label}${uniqueSuffix()}`
  seeded.markers.push(partner)
  const saved = await api<{ openEvent?: { updatedAt?: string }; categories?: { id: string }[] }>(
    'PUT',
    `/api/open_events/events/${refs.clubEvent}`,
    {
      data: {
        signupEnabled: true,
        signupClosesAt: zoneInstant(addDays(refs.today, 5), '20:00'),
        contactName: 'Organizator turnieju',
        partnerClubs: [{ name: partner }],
        categories: [
          {
            name: 'Rocznik 2016',
            kind: 'team',
            birthYearFrom: 2016,
            birthYearTo: 2016,
            places: 12,
            feeStandard: 15000,
          },
        ],
        updatedAt: null,
      },
      status: 200,
    },
  )
  refs.openEventClubEvent = refs.clubEvent
  refs.openEventUpdatedAt = String(saved.body?.openEvent?.updatedAt)
  refs.openEventCategory = String(saved.body?.categories?.[0]?.id)
  const tag = `${seeded.label.toLowerCase()}${uniqueSuffix()}`
  const email = `entrant-${tag}@example.test`
  const teamName = `Orlik ${tag}`
  seeded.markers.push(email, teamName)
  await confirmedEntry(refs.clubSlug, refs.clubEventSlug, teamEntry(refs.openEventCategory, email, { teamName }))
  const list = await listEntries(request, admin, { clubEventId: refs.clubEvent })
  expect(list.status, JSON.stringify(list.body)).toBe(200)
  seeded.responses.push(list.body)
  const entry = list.body?.items.find((item) => item.title === teamName)
  expect(entry, 'the confirmed entry is in the list').toBeTruthy()
  refs.openEntry = String(entry?.id)
  refs.openEntryUpdatedAt = String(entry?.updatedAt)
}
