'use client'
// `/club/open-events/entries/[id]` — one entry on the phone (open tournaments spec M-OE3, REQ-OE07…REQ-OE09; #1112):
// the shared entry content in the member frame, with the decisions in bottom sheets above the bottom navigation. "Back
// to entries" leads to the entries of the entry's event.
import { CLUB_OPEN_EVENTS_HREF } from './open-events-client'
import { clubEntriesHref } from '../../lib/paths'
import { EntryView } from './EntryView'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import type { EntryDetail } from './entries-client'

function listHref(entry: EntryDetail | null): string {
  return entry ? clubEntriesHref(entry.clubEventId, entry.tab ?? undefined) : CLUB_OPEN_EVENTS_HREF
}

export function EntryPage({ id }: { id: string }) {
  return (
    <OpenEventsClubFrame skeleton="fields">
      {() => <EntryView id={id} listHref={listHref} shell="member" />}
    </OpenEventsClubFrame>
  )
}
