// `clubUsageCounts.facilities` (#1951; the usage counts of #1396): the adoption counts of one club day that
// `facilities` owns, read by the usage statistics with `hasRegistration` in the club's own job, in the club's scope.
// Only integers leave `facilities`: no id, no name, no amount.
//
// - `adoption.places.total` (rolling) / `adoption.places.added`: the club's places not deleted, created before the end
//   of the day / during the day, through the optional `clubCorePlaces.placeCounts` (absent without it);
// - `adoption.bookings.total` (rolling) / `adoption.bookings.added`: rentals in a booked status
//   (`BOOKED_RENTAL_STATUSES`) and internal bookings not cancelled, not deleted, created before the end of the day /
//   during the day.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubUsageCountsContributor, UsageCounts } from '@vereino/core'
import type { ClubCorePlacesService } from '../../club_core/services/places'
import { InternalBooking, Rental } from '../data/entities'
import { BOOKED_RENTAL_STATUSES } from '../lib/rentals'

const CLUB_CORE_PLACES = 'clubCorePlaces'

async function bookingCount(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  createdAt: { $lt: Date; $gte?: Date },
): Promise<number> {
  const rentals = await em.count(Rental, {
    ...scope,
    deletedAt: null,
    status: { $in: [...BOOKED_RENTAL_STATUSES] },
    createdAt,
  })
  const internal = await em.count(InternalBooking, { ...scope, deletedAt: null, status: 'confirmed', createdAt })
  return rentals + internal
}

export function createFacilitiesUsageContributor(
  container: AwilixContainer,
): ClubUsageCountsContributor<EntityManager> {
  return {
    async count(em, scope, request) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const counts: UsageCounts = {
        'adoption.bookings.added': await bookingCount(em, clubScope, { $gte: request.from, $lt: request.to }),
      }
      if (request.rolling) counts['adoption.bookings.total'] = await bookingCount(em, clubScope, { $lt: request.to })
      if (container.hasRegistration(CLUB_CORE_PLACES)) {
        const places = await container
          .resolve<ClubCorePlacesService>(CLUB_CORE_PLACES)
          .placeCounts(clubScope, { from: request.from, to: request.to }, em)
        counts['adoption.places.added'] = places.added
        if (request.rolling) counts['adoption.places.total'] = places.total
      }
      return counts
    },
  }
}
