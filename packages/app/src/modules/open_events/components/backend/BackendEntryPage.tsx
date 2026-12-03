'use client'
// `/backend/open_events/entries/[id]` (open tournaments spec B-OE1, M-OE3; #1112): the M-OE3 entry content in the
// back-office shell — a side sheet for the decisions, "Back to entries" to the B-OE1 table.
import { BACKEND_ENTRIES_HREF } from '../../lib/paths'
import { EntryView } from '../club/EntryView'

const listHref = (): string => BACKEND_ENTRIES_HREF

export function BackendEntryPage({ id }: { id: string }) {
  return <EntryView id={id} listHref={listHref} shell="backend" />
}
