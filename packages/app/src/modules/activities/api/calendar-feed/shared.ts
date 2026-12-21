// What the member routes of the calendar feed answer (calendar subscription feed spec *API*, #1827): the feed view and,
// after create or reissue, the address in its three forms — shown once, never stored or logged.
import type { AwilixContainer } from 'awilix'
import { z } from 'zod'
import type { CalendarFeedCommandResult } from '../../commands/calendar-feeds'
import { CALENDAR_FEED_PERSPECTIVES, calendarFeedAddresses } from '../../lib/calendar-feed'
import { clubOfFeed } from '../../services/calendar-feeds'

export const calendarFeedViewSchema = z.object({
  id: z.uuid(),
  perspectives: z.array(z.enum(CALENDAR_FEED_PERSPECTIVES)),
  showPlace: z.boolean(),
  showFirstNames: z.boolean(),
  locale: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
  lastReadOn: z.string().nullable(),
  updatedAt: z.string(),
})

export const calendarFeedIssuedSchema = z.object({
  feed: calendarFeedViewSchema,
  address: z.string(),
  webcalAddress: z.string(),
  googleAddress: z.string(),
})

/** The response of create and reissue: the feed and the address forms on the club's own address. */
export async function issuedFeedResponse(
  container: AwilixContainer,
  result: CalendarFeedCommandResult,
): Promise<z.infer<typeof calendarFeedIssuedSchema>> {
  if (!result.rawToken) throw new Error('[internal] an issued calendar feed carries its raw token')
  const { baseUrl } = await clubOfFeed(container, { tenantId: result.tenantId, organizationId: result.organizationId })
  return { feed: result.feed, ...calendarFeedAddresses(baseUrl, result.rawToken) }
}

/** Every member route answers without a cache: the address appears in two of them. */
export const NO_STORE = { 'cache-control': 'private, no-store' }
