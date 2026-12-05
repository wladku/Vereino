// The public and member paths of the entries of `open_events` (open tournaments spec P-OE2…P-OE4, M-OE3, B-OE1; #1112).
// Client-safe: the pages, the e-mails and the notices link with these.

const segment = (value: string): string => encodeURIComponent(value)

/** The public club event page (P-OE1, `club_core`). */
export function publicEventPath(clubSlug: string, eventSlug: string): string {
  return `/p/${segment(clubSlug)}/events/${segment(eventSlug)}`
}

/** P-OE2: the sign-up form of an open event. */
export function signupPath(clubSlug: string, eventSlug: string): string {
  return `${publicEventPath(clubSlug, eventSlug)}/signup`
}

/** P-OE3: the confirmation page (the token is posted in the body of the API call, never spent by the GET). */
export function entryConfirmPath(clubSlug: string, token: string): string {
  return `/p/${segment(clubSlug)}/entries/confirm/${segment(token)}`
}

/** P-OE4: the status page. */
export function entryStatusPath(clubSlug: string, token: string): string {
  return `/p/${segment(clubSlug)}/entries/status/${segment(token)}`
}

/** The public API of an open event. */
export function publicEventApi(clubSlug: string, eventSlug: string): string {
  return `/api/open_events/public/${segment(clubSlug)}/events/${segment(eventSlug)}`
}

/** The public API of a club's entries (confirm, status, withdraw, resend). */
export function publicEntriesApi(clubSlug: string): string {
  return `/api/open_events/public/${segment(clubSlug)}/entries`
}

/** M-OE3: the entries of one club event, optionally on a tab. */
export function clubEntriesHref(clubEventId: string, tab?: string): string {
  const base = `/club/open-events/${segment(clubEventId)}/entries`
  return tab ? `${base}?tab=${segment(tab)}` : base
}

/** M-OE3: one entry. */
export function clubEntryHref(entryId: string): string {
  return `/club/open-events/entries/${segment(entryId)}`
}

/** B-OE1. */
export const BACKEND_ENTRIES_HREF = '/backend/open_events/entries'

/** M-OE4 (#1114): the check-in of one club event, on the day. */
export function clubCheckInHref(clubEventId: string): string {
  return `/club/open-events/${segment(clubEventId)}/check-in`
}

/** M-OE5 (#1114): the start list's print page (the browser saves it as PDF). */
export function clubStartListPrintHref(clubEventId: string): string {
  return `/club/open-events/${segment(clubEventId)}/start-list/print`
}

/** M-OE6 (#1114): the final standings of the team categories of one club event. */
export function clubStandingsHref(clubEventId: string): string {
  return `/club/open-events/${segment(clubEventId)}/standings`
}

/** M-OE5 (#1114): the start list's API, JSON or the CSV download. */
export function startListApi(clubEventId: string, format: 'json' | 'csv' = 'json'): string {
  const base = `/api/open_events/events/${segment(clubEventId)}/start-list`
  return format === 'csv' ? `${base}?format=csv` : base
}

/** M-OE6 (#1114): the standings API of one category. */
export function standingsApi(categoryId: string): string {
  return `/api/open_events/categories/${segment(categoryId)}/standings`
}
