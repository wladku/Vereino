// open_events records of the cross-club isolation guard (#628; open tournaments spec phase 1, TEST-OE08, #1111): the
// public club event of the club_core seed gets sign-up settings with one team category and a partner club. The club
// event id is the `foreign-id` of the member routes, its slug the public probe's foreign event; the partner club's name
// is a marker of the club.
import { addDays, zoneInstant } from '../activities'
import { uniqueSuffix } from '../club'
import type { ModuleSeed } from './seed'

export const seedOpenEvents: ModuleSeed = async ({ seeded, api }) => {
  const { refs } = seeded
  const partner = `Partner ${seeded.label}${uniqueSuffix()}`
  seeded.markers.push(partner)
  const saved = await api<{ openEvent?: { updatedAt?: string } }>('PUT', `/api/open_events/events/${refs.clubEvent}`, {
    data: {
      signupEnabled: true,
      signupClosesAt: zoneInstant(addDays(refs.today, 5), '20:00'),
      contactName: 'Organizator turnieju',
      partnerClubs: [{ name: partner }],
      categories: [
        { name: 'Rocznik 2016', kind: 'team', birthYearFrom: 2016, birthYearTo: 2016, places: 12, feeStandard: 15000 },
      ],
      updatedAt: null,
    },
    status: 200,
  })
  refs.openEventClubEvent = refs.clubEvent
  refs.openEventUpdatedAt = String(saved.body?.openEvent?.updatedAt)
}
