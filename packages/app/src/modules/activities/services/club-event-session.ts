// The bridge from a session change to `activities.club_event.updated` (open tournaments spec DD-OE03; #1111): a part's
// session is moved or cancelled through the session commands, which know nothing of club events, so the two subscribers
// `club-event-session-updated` / `-cancelled` look up the session's club event here and announce it.
import type { AwilixContainer } from 'awilix'
import { emitClubEventUpdated } from '../commands/shared'
import { createClubEventFacts } from './club-event-facts'
import type { ActivitiesScope } from './directory'

export async function announceClubEventOfSession(
  container: AwilixContainer,
  scope: ActivitiesScope,
  occurrenceId: string,
): Promise<void> {
  const clubEventId = await createClubEventFacts(container).clubEventOfOccurrence(scope, occurrenceId)
  if (clubEventId) await emitClubEventUpdated({ ...scope, clubEventId })
}
